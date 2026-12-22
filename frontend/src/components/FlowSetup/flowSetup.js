import { call, createResource, getCachedResource, toast } from 'frappe-ui'
import { computed, reactive, ref, watch } from 'vue'
import {
  PIECES,
  SECTIONS,
  getNextPieceKey,
  getPiece,
  getResultLine,
  getScene,
  getSection,
  isSectionDone,
  isSubStep,
} from './steps'
import { getSavedChips } from './pieces/choiceList'
import { getBoard, getSavedStages } from './pieces/stages'
import { LISTS, getSavedRows } from './pieces/lists'
import { forgetLinkLater, forgetPublished } from './pieces/form/savedForm'
import {
  forgetTranscript,
  getKeptLines,
  keepTranscript,
} from './savedTranscript'
import { refreshHome } from '@/composables/homeWidget'

/*
 * Flow plays a save in the live preview before its result line comes in (ms
 * from the start): its cursor presses, the change comes in, the changed part
 * glows; then the status line says Done and the line lands.
 */
export const APPLY_TIMES = {
  press: 600,
  applied: 720,
  glow: 1450,
  done: 1500,
  after: 700,
}

/*
 * The Flow-led setup's state: the transcript, the open piece and the step
 * statuses. CRM drives the steps; the server keeps the statuses. Pieces save
 * through CRM APIs, then call `finishPiece`. FlowSetup.vue makes one with
 * `createFlowSetup` and provides it as 'flowSetup'. `onWelcome` shows the
 * welcome again; `hasSampleData` drives the CRM sidebar's sample data notice. The
 * sample data job reports through `socket` (crm_demo_data_ready, crm_demo_data_failed).
 */
export function createFlowSetup({
  onGuided,
  onWelcome = () => {},
  hasSampleData = ref(false),
  socket = null,
}) {
  const status = createResource({
    url: 'crm.api.setup.get_setup_status',
    method: 'GET',
    cache: STATUS_CACHE,
    auto: true,
  })
  // the describe-first draft (crm/api/setup/setup_draft.py); the describe piece loads it
  const draft = createResource({
    url: 'crm.api.setup.draft.get_setup_draft',
    method: 'GET',
    cache: DRAFT_CACHE,
  })

  const state = reactive({
    // loading, welcome, then chat
    phase: 'loading',
    started: false,
    messages: [],
    // { key, change, resume, prefill, path }
    open: null,
    // branches picked by Channels that open next
    queue: [],
    steps: {},
    // steps still to do (server rule, `setup_left`): Ready's "Still to do" and Home's line
    left: [],
    busy: false,
    typing: false,
    // Flow cannot reach the AI: retry, or guided Setup at the next undone step
    down: false,
    // Flow failed on this typed message; Try again sends it again
    failed: null,
    // the failure may pass (rate limit, unknown): Try again comes before guided Setup
    retryFirst: false,
    // guided Setup took over; it happens once
    handedOver: false,
    // how many leads the CRM holds, sample leads left out, for the Leads row; Ready loads it
    leadCount: null,
    // Remove runs on the sample data (the piece or Ready)
    removingSamples: false,
    // setup is complete and FlowSetup.vue is opening the CRM
    opening: false,
    // { piece, label, done }: Flow plays a save in the live preview (`sayDone`)
    working: null,
  })

  // Pieces write drafts here; the preview only reads it (shape: crm#4295).
  const setupPreview = reactive({
    brand: { name: '', logo: '', favicon: '' },
    channels: [],
    leads: [],
    form: { title: '', fields: [] },
    invites: [],
    owners: { mode: '', users: [] },
    // the deal stages piece's draft: open stages in order, as { label, color }
    stages: [],
    // each choice list piece's draft rows ({ label, color, closed }), by list key; Flow is told the open labels
    lists: {},
    // the open step's preview (steps/*.js `preview`): the camera's region, whether the window
    // reaches into the chat, the Settings page it stands for, and a record scene's record and field
    region: 'brand',
    wide: false,
    settings: '',
    record: '',
    field: '',
  })

  // statuses this page saved: a cached or in-flight GET cannot undo them
  const saved = {}
  let leadsAsked = false
  let draftLoad = null
  // the failed turn's own send (a follow-up's answer), for Try again
  let failedAsk = null

  // reopened from Home's setup line after "Open your CRM": no welcome or guided Setup to go to
  const isCompleted = computed(() => Boolean(status.data?.setup_completed))

  const openSection = computed(() =>
    state.open ? getPiece(state.open.key).section : null,
  )

  /* Every piece of the section has a status, and none is queued or open for the first time. */
  function isDone(section) {
    if (!isSectionDone(section, state.steps)) return false
    const waiting = [
      ...state.queue,
      state.open?.change ? null : state.open?.key,
    ]
    return !waiting.some((key) => key && getPiece(key).section === section)
  }

  let lastId = 0
  // `piece` is the piece that said it, so a sub-step's result line can reopen it
  function add(kind, text, section, piece = state.open?.key) {
    state.messages.push({ id: ++lastId, kind, text, section, piece })
  }

  /* `offer` opens the piece for one reason another piece gave, such as a form's past entries for the sheet. */
  function openPiece(
    key,
    { lines, change = false, resume = null, offer = null } = {},
  ) {
    const section = getPiece(key).section
    const entry = getPiece(key)
    for (const text of lines ?? entry.say.ask(status.data ?? {}))
      add('flow', text, section, key)
    state.open = { key, change, resume, prefill: null, path: null, offer }
    framePreview(entry)
  }

  /* The preview frames the step's scene. */
  function framePreview(entry) {
    Object.assign(setupPreview, {
      region: getScene(entry, state.steps),
      wide: Boolean(entry.preview.wide),
      settings: entry.preview.settings?.() ?? '',
      record: entry.preview.record ?? '',
      field: entry.preview.field ?? '',
    })
  }

  /*
   * After the welcome, or on a reload mid-setup: each step's kept lines, or its
   * lines drawn from saved data when this browser kept none, then the next piece.
   */
  function enterChat({ greet }) {
    state.phase = 'chat'
    // a new run: a form an earlier run published is one the site had before
    if (greet) {
      forgetPublished()
      forgetLinkLater()
      forgetTranscript()
    }
    const drawn = new Set()
    for (const section of SECTIONS) {
      if (section.key === 'ready') continue
      const kept = getKeptLines(section.key, state.steps)
      for (const line of kept)
        add(line.kind, line.text, line.section, line.piece ?? null)
      if (kept.length) continue
      addSavedLines(section.key)
      drawn.add(section.key)
    }
    if (!greet && isDescribeRun(state.steps, isCompleted.value))
      addDraftLines(drawn)
    // back from a mailbox sign-in started from Change: the email piece takes the result
    if (!greet && hasEmailSignIn() && state.steps.email) {
      return openPiece('email', {
        lines: [getPiece('email').say.change()],
        change: true,
        resume: getNextPieceKey(state.steps, { completed: isCompleted.value }),
      })
    }
    const next = getNextPieceKey(state.steps, { completed: isCompleted.value })
    const isDrafted = state.steps.describe === 'done' && !isCompleted.value
    if (!greet && isDrafted && next === 'channels')
      return openReviewOrChannels()
    const first = greet
      ? __(
          "I'll set up your CRM with you. For each part I'll explain it in a line, then set it up.",
        )
      : undefined
    openWelcomeBack(next, first)
  }

  function openWelcomeBack(
    key,
    first = __("Welcome back. Let's carry on where you left off."),
  ) {
    openPiece(key, {
      lines: [first, ...getPiece(key).say.ask(status.data ?? {})],
    })
  }

  /* A reload after the describe card: the review list while the draft has parts, else Channels. */
  async function openReviewOrChannels() {
    // the cached draft draws the first frame
    if (!draft.data) await loadDraft()
    const parts = Object.keys(draft.data?.parts ?? {})
    openWelcomeBack(parts.length ? 'review' : 'channels')
  }

  /*
   * A section's lines from saved data (another browser, cleared storage): for
   * each piece answered, Flow's question and the piece's result line, tagged
   * with the piece so a sub-step keeps its Change. A done section with no
   * answered piece still gets its folded row.
   */
  function addSavedLines(section) {
    const data = status.data ?? {}
    const answered = PIECES.filter(
      (entry) =>
        entry.section === section &&
        ['done', 'skipped'].includes(state.steps[entry.key]),
    )
    if (!answered.length && isSectionDone(section, state.steps))
      return add('ok', '', section, null)
    for (const entry of answered) {
      for (const text of entry.say.asked(data))
        add('flow', text, section, entry.key)
      add('ok', getResultLine(entry, data, state.steps), section, entry.key)
    }
  }

  /*
   * A step's lines from the stored describe-first draft (`savedLines`), in the
   * sections drawn from saved data: before its result line, or while it is
   * still open, before the section's first line. The draft comes in after them.
   */
  async function addDraftLines(sections) {
    await loadDraft()
    for (const entry of PIECES) {
      if (!entry.savedLines || !sections.has(entry.section)) continue
      const lines = entry.savedLines(draft.data ?? {}).map((line) => ({
        id: ++lastId,
        ...line,
        section: entry.section,
        piece: entry.key,
      }))
      state.messages.splice(getDraftLinesIndex(entry), 0, ...lines)
    }
  }

  function getDraftLinesIndex(entry) {
    const { messages } = state
    const result = messages.findIndex(
      (message) => message.piece === entry.key && message.kind === 'ok',
    )
    if (result >= 0) return result
    const first = messages.findIndex(
      (message) => message.section === entry.section,
    )
    return first >= 0 ? first : messages.length
  }

  async function startWithFlow() {
    if (state.busy) return
    state.busy = true
    try {
      await call('crm.api.setup.start_setup', { setup_mode: 'flow' })
      state.started = true
    } catch (error) {
      console.error('Flow setup could not start', error)
      state.down = true
    } finally {
      state.busy = false
    }
    // back from the welcome with steps done: carry on, as on a reload
    enterChat({ greet: !Object.keys(state.steps).length })
  }

  /* "Set up myself" and the AI-failure fallback. start_setup("guided") queues the demo data. */
  async function setUpMyself() {
    if (state.busy) return
    state.busy = true
    try {
      await call('crm.api.setup.start_setup', { setup_mode: 'guided' })
      handOver()
    } catch (error) {
      showError(error)
    } finally {
      state.busy = false
    }
  }

  /* "Back to start": the welcome again; steps and saved records stay. */
  async function backToStart() {
    if (state.busy || state.opening) return
    state.busy = true
    try {
      await reopenWelcome()
      onWelcome()
    } catch (error) {
      showError(error)
    } finally {
      state.busy = false
    }
  }

  /*
   * A piece is saved or skipped. `steps` marks other steps too, such as the
   * branches Channels did not pick; `queue` opens these pieces next. With
   * `applying` (what Flow is doing, such as "Setting your brand"), the save
   * plays in the live preview before the line comes in. `next` is what Flow
   * says after the line ({ lines }), and the piece it opens with an `offer`
   * ({ key, offer }) in place of the next one.
   */
  async function finishPiece(
    key,
    {
      line,
      status: pieceStatus = 'done',
      steps = {},
      queue,
      applying,
      next,
    } = {},
  ) {
    if (state.busy || state.open?.key !== key) return false
    state.busy = true
    try {
      await saveSteps(key, pieceStatus, steps)
    } catch (error) {
      showError(error)
      return false
    } finally {
      state.busy = false
    }
    const { change, resume } = state.open
    setup.settle(key)
    // reload under the play, so the preview's Draft badge reads fresh data when it ends
    status.reload()
    if (line) await sayDone(line, { applying })
    if (queue)
      state.queue = queue.filter((queued) => state.steps[queued] !== 'done')
    else state.queue = state.queue.filter((queued) => queued !== key)
    if (next?.key) {
      const { lines, offer } = next
      openPiece(next.key, { lines, offer, change, resume })
      return true
    }
    for (const text of next?.lines ?? []) say('flow', text)
    openAfter(change ? resume : null)
    return true
  }

  /* A piece's own line in its step: the question it asked, what the user picked. */
  function say(kind, text) {
    add(kind, text, openSection.value)
  }

  /*
   * A save's result line. `applying` plays the save in the live preview
   * first, under that label; busy holds the chat still until the play ends.
   */
  async function sayDone(line, { applying } = {}) {
    if (!applying) return say('ok', line)
    state.busy = true
    state.working = { piece: state.open?.key, label: applying, done: false }
    const working = state.working
    try {
      await wait(APPLY_TIMES.done)
      working.done = true
      say('ok', line)
      await wait(APPLY_TIMES.after)
    } finally {
      state.working = null
      state.busy = false
    }
  }

  function skipPiece(key, line) {
    return finishPiece(key, { line, status: 'skipped' })
  }

  /* The piece's own status goes last: if an earlier one fails, the piece stays open. */
  async function saveSteps(key, pieceStatus, extra) {
    const statuses = [...Object.entries(extra), [key, pieceStatus]]
    for (const [step, value] of statuses) {
      // an end page (Review, Ready) keeps no status
      if (getPiece(step)?.kind === 'end') continue
      const result = await call('crm.api.setup.set_step', {
        step,
        status: value,
      })
      saved[step] = value
      state.steps = result.setup_steps
      state.left = result?.setup_left ?? []
    }
  }

  function openAfter(resume) {
    // an end page set aside (the review list) is always where it goes back to
    const isEnd = getPiece(resume)?.kind === 'end'
    const next =
      state.queue[0] ??
      (isEnd
        ? resume
        : getNextPieceKey(state.steps, { completed: isCompleted.value }))
    if (resume && next === resume) {
      // said once: back from Ready's lists one after another, Ready says it the first time only
      const line = getPiece(next).say.back()
      const section = getPiece(next).section
      const last = state.messages.findLast((entry) => entry.section === section)
      return openPiece(next, { lines: last?.text === line ? [] : [line] })
    }
    openPiece(next)
  }

  /* Ready's "Still to do": a piece put off opens at the bottom; Ready comes back after it. */
  function openLeft(key) {
    if (state.busy || state.open?.key !== 'ready') return
    openPiece(key)
  }

  /*
   * Change on a done step: its piece opens again at the bottom, prefilled by the
   * piece itself. A sub-step (a piece of a step with several, such as Email in
   * Leads) can be redone once it is done or skipped, while its step is still open.
   */
  function startChange(pieceKey) {
    if (state.busy || !canChange(pieceKey)) return
    const resume = state.open?.change ? state.open.resume : state.open?.key
    const lines = [getPiece(pieceKey).say.change()]
    openPiece(pieceKey, { lines, change: true, resume })
  }

  function canChange(pieceKey) {
    const entry = getPiece(pieceKey)
    if (!entry?.say.change || state.open?.key === pieceKey) return false
    if (isSubStep(pieceKey))
      return ['done', 'skipped'].includes(state.steps[pieceKey])
    return isDone(entry.section)
  }

  /* A sub-step's result line: Change on it, or Changing while it is open again. */
  function getSubStepAction(pieceKey) {
    if (!isSubStep(pieceKey)) return null
    if (state.open?.key === pieceKey)
      return state.open.change ? 'changing' : null
    return canChange(pieceKey) ? 'change' : null
  }

  /* The sub-step a Change in its own step set aside: its line in the chat goes back to it. */
  const setAsideSubStep = computed(() => {
    const resume = state.open?.change && state.open.resume
    const isSameStep = getPiece(resume)?.section === openSection.value
    return resume && isSameStep ? resume : null
  })

  /* The step left open when a Change began: its line and its header step go back to it. */
  function isSetAside(section) {
    const resume = state.open?.change && state.open.resume
    return Boolean(resume) && getPiece(resume)?.section === section
  }

  /*
   * What choosing a step does, from its line in the chat or the header: back to
   * the step a Change set aside, Change on another done step, or nothing.
   */
  function getStepSwitch(section) {
    if (isSetAside(section)) return 'back'
    const piece = getSection(section)?.piece
    const isOpen = openSection.value === section
    if (!isOpen && getPiece(piece)?.say.change && isDone(section))
      return 'change'
    return null
  }

  function switchToStep(section) {
    const action = getStepSwitch(section)
    if (action === 'back') cancelChange()
    if (action === 'change') startChange(getSection(section).piece)
  }

  /*
   * A review row opens its step's piece in place, on the draft (useStep's review mode);
   * the preview frames the step's scene until it closes.
   */
  function openReviewRow(key) {
    if (state.busy || state.open?.key !== 'review') return
    state.open.review = key
    framePreview(getPiece(key))
  }

  function closeReviewRow() {
    if (state.open?.key !== 'review') return
    state.open.review = null
    framePreview(getPiece('review'))
  }

  /* A step with no draft part still to do (email, import): its piece opens as it is, then back to the review list. */
  function openFromReview(key) {
    if (state.busy || state.open?.key !== 'review') return
    openPiece(key, { change: true, resume: 'review' })
  }

  /* An extra piece from Ready's pills: it opens like a Change, so Cancel goes back to Ready. */
  function openExtra(pieceKey) {
    const entry = getPiece(pieceKey)
    if (state.busy || entry?.kind !== 'extra' || state.open?.key === pieceKey)
      return
    openPiece(pieceKey, { change: true, resume: state.open?.key ?? 'ready' })
  }

  /* `line` is what the user said: Keep it as it was, or Not now for an extra piece. */
  function cancelChange(line = __('Keep it as it was')) {
    if (!state.open?.change || state.busy) return
    setup.settle(state.open.key)
    add('me', line, openSection.value)
    openAfter(state.open.resume)
  }

  /*
   * Typed text goes to Flow through the `answer` seam (setupAgent.js), unless the
   * open piece takes it (useStep `take`), as the describe card takes its description.
   * The piece sends what it took with `toPiece` false.
   */
  async function send(text, { toPiece = true } = {}) {
    if (!text || state.down || state.typing) return false
    if (toPiece && state.open?.take?.(text)) return true
    add('me', text, openSection.value)
    await reply(text)
    return true
  }

  /* The follow-up card's answer (`payload`, { answer } or { skipped: true }); `line` is the user's line. */
  async function replyToFollowUp(payload, line) {
    if (state.down || state.typing) return false
    add('me', line, openSection.value)
    // Try again answers the question while it still waits; once a failed run took it, the line goes as a message
    const ask = () =>
      setup.asking.value
        ? setup.answerFollowUp(payload)
        : setup.answer(line, { step: state.open?.key, preview: setupPreview })
    await reply(line, false, ask)
    return true
  }

  // Flow's reply, then CRM's lines about it; a failure keeps the text (and its send) for Try again
  async function reply(text, again = false, ask = null) {
    Object.assign(state, { typing: true, failed: null })
    failedAsk = null
    try {
      const { text: answer, lines = [] } =
        (await (ask?.() ??
          setup.answer(text, {
            step: state.open?.key,
            preview: setupPreview,
            again,
          }))) ?? {}
      if (answer) say('answer', answer)
      for (const line of lines) say('flow', line)
      state.retryFirst = false
    } catch (error) {
      console.error('Flow could not answer', error)
      failedAsk = ask
      fail(text, error, again)
    } finally {
      state.typing = false
    }
  }

  // Flow down, or a second failure of the same message, shows the AI-failure state
  function fail(text, error, again) {
    state.failed = text
    state.retryFirst = !error?.isDown && !again && Boolean(error?.kind)
    state.down = !state.retryFirst
  }

  /*
   * Flow drafts the open piece without a typed message: `request` goes to it as
   * the user's turn and is not shown. Its reply shows (CRM's line when it has
   * none); a failure only leaves the piece as it is. The piece stays open to edits while Flow drafts.
   */
  async function draftPiece(key, request) {
    if (state.down || state.typing || state.open?.key !== key) return false
    state.typing = true
    try {
      const { text, lines = [] } =
        (await setup.answer(request, { step: key, preview: setupPreview })) ??
        {}
      if (state.open?.key !== key) return false
      if (text) say('answer', text)
      else if (lines.length) say('flow', lines[0])
      return true
    } catch (error) {
      console.warn('Flow could not draft the piece', error)
      return false
    } finally {
      state.typing = false
    }
  }

  /* The draft, read once a page: the describe card, or a reload of a run on the describe-first path. */
  function loadDraft() {
    draftLoad ??= Promise.resolve(draft.reload()).catch((error) => {
      draftLoad = null
      console.error('Could not load the setup draft', error)
    })
    return draftLoad
  }

  /* The draft's one writer: `changes` as save_setup_draft takes them; the whole draft comes back. */
  async function saveDraft(changes) {
    const saved = await call('crm.api.setup.draft.save_setup_draft', changes)
    draft.setData(saved)
    return saved
  }

  /* Flow fills the open piece from what the user typed (`fill_piece`). Another step stays shut. */
  function fillPiece(key, values, path = null) {
    if (state.open?.key !== key) return false
    Object.assign(state.open, { prefill: values, path })
    return true
  }

  /*
   * The CRM's newest leads, for the preview: after a reload the rows a piece
   * drew are gone, and the site may have leads already (guided Setup's
   * samples, a form). Asked until there are some: an inbox still syncing has
   * none yet.
   */
  async function loadPreviewLeads() {
    if (leadsAsked || setupPreview.leads.length) return
    leadsAsked = true
    try {
      const leads = await call('frappe.client.get_list', {
        doctype: 'CRM Lead',
        fields: ['lead_name', 'organization', 'source', 'status', 'lead_owner'],
        order_by: 'creation desc',
        limit_page_length: PREVIEW_LEADS,
      })
      if (!leads.length) leadsAsked = false
      // a piece that drew its own rows meanwhile keeps them
      else if (!setupPreview.leads.length)
        setupPreview.leads = leads.map(toPreviewLead)
    } catch (error) {
      console.error('Could not load the leads for the preview', error)
    }
  }

  async function loadLeadCount() {
    try {
      const count = await call('frappe.client.get_count', {
        doctype: 'CRM Lead',
      })
      const samples = status.data?.sample_records?.leads ?? 0
      state.leadCount = Math.max(count - samples, 0)
    } catch (error) {
      console.error('Could not count leads', error)
    }
  }

  /* The sample data's state lives in the status: the job's events and Remove update it. */
  function setSampleData(sampleData, records) {
    status.setData((data) => ({
      ...data,
      sample_data: sampleData,
      ...(records && { sample_records: records }),
    }))
  }

  /*
   * "Add sample data", and Try again after a failed run. The job runs in the
   * background (about 10 s): the row shows a spinner until its event comes in.
   */
  async function addSampleData() {
    if (state.busy) return false
    state.busy = true
    try {
      const result = await call('crm.api.setup.add_sample_data')
      setSampleData(result.sample_data)
      return true
    } catch (error) {
      showError(error)
      return false
    } finally {
      state.busy = false
    }
  }

  /* Removing takes a few seconds; busy keeps Back to start and Set up myself off meanwhile. */
  async function removeSampleData() {
    if (state.busy) return false
    state.busy = state.removingSamples = true
    try {
      await call('crm.api.settings.discard_demo_data')
    } catch (error) {
      toast.error(error?.messages?.[0] || __('Could not remove sample data'))
      return false
    } finally {
      state.busy = state.removingSamples = false
    }
    setSampleData('none', { leads: 0, deals: 0 })
    onSampleDataChanged(false)
    if (state.leadCount !== null) loadLeadCount()
    return true
  }

  // the sample leads came or went: the sidebar notice, Home and the preview's rows follow
  function onSampleDataChanged(has) {
    hasSampleData.value = has
    refreshHome()
    if (!has) setupPreview.leads = []
    leadsAsked = false
    loadPreviewLeads()
  }

  function onSampleDataReady() {
    status.reload()
    onSampleDataChanged(true)
  }

  function onSampleDataFailed() {
    setSampleData('failed')
  }
  socket?.on('crm_demo_data_ready', onSampleDataReady)
  socket?.on('crm_demo_data_failed', onSampleDataFailed)

  function dispose() {
    socket?.off('crm_demo_data_ready', onSampleDataReady)
    socket?.off('crm_demo_data_failed', onSampleDataFailed)
  }

  /*
   * "Open your CRM": setup is complete for the site, then FlowSetup.vue plays
   * the move into the CRM. "Skip for now" on the welcome (`skip`) completes it
   * on the Flow path with every step left, so Home's line brings the chat back.
   */
  async function openCrm({ skip = false } = {}) {
    if (state.busy || state.opening) return
    state.busy = true
    try {
      const result = await call('crm.api.setup.complete_setup', { skip })
      state.left = result?.setup_left ?? []
    } catch (error) {
      state.busy = false
      return showError(error)
    }
    window.crm_setup_pending = false
    // with steps left, Home's line can bring the setup chat back
    window.flow_setup_eligible = state.left.length > 0
    // busy stays on: no piece or Change runs while the CRM opens
    state.opening = true
  }

  async function tryAgain() {
    if (state.typing) return
    if (state.failed) {
      state.down = false
      return reply(state.failed, true, failedAsk)
    }
    state.typing = true
    try {
      if (!state.started) {
        await call('crm.api.setup.start_setup', { setup_mode: 'flow' })
        state.started = true
      }
      state.down = !(await setup.retry())
    } catch (error) {
      console.error('Flow is still unreachable', error)
    } finally {
      state.typing = false
    }
  }

  // The cached status draws the first frame; the fresh one can still move it on.
  function load(data) {
    if (!data) return
    state.steps = { ...data.setup_steps, ...saved }
    state.left = data.setup_left ?? []
    seedPreview(setupPreview, data)
    if (data.setup_mode === 'guided') return handOver()
    loadPreviewLeads()
    // a completed setup reopened from Home goes straight back to the chat, never the welcome
    const inChat = data.setup_mode === 'flow' || data.setup_completed
    if (inChat && state.phase !== 'chat') {
      state.started = true
      return enterChat({ greet: false })
    }
    if (state.phase === 'loading') state.phase = 'welcome'
  }
  watch(() => status.data, load, { immediate: true })
  watch(
    () => [state.messages.length, state.steps],
    () => state.phase === 'chat' && keepTranscript(state.messages, state.steps),
  )
  // Home reads it after "Finish later" or "Open your CRM", with no request of its own
  watch(
    () => state.left,
    (left) => (window.flow_setup_left = left),
  )

  function handOver() {
    if (state.handedOver) return
    state.handedOver = true
    onGuided(getGuidedStep(state.steps))
  }

  const setup = {
    status,
    draft,
    loadDraft,
    saveDraft,
    state,
    setupPreview,
    openSection,
    isCompleted,
    isDone,
    startWithFlow,
    setUpMyself,
    backToStart,
    finishPiece,
    skipPiece,
    say,
    sayDone,
    startChange,
    getSubStepAction,
    setAsideSubStep,
    openLeft,
    openExtra,
    openReviewRow,
    closeReviewRow,
    openFromReview,
    cancelChange,
    isSetAside,
    getStepSwitch,
    switchToStep,
    send,
    replyToFollowUp,
    draftPiece,
    fillPiece,
    loadLeadCount,
    addSampleData,
    removeSampleData,
    dispose,
    openCrm,
    skipSetup: () => openCrm({ skip: true }),
    tryAgain,
    // seams setupAgent.js fills: Flow's reply to typed text, Flow back after a failure,
    // and how a piece Flow filled ended
    answer: async () => null,
    retry: async () => true,
    settle: () => {},
    // the describe card's: Flow's waiting follow-up question or draft, its answer, and Flow idle after a reload
    asking: ref(null),
    drafting: ref(false),
    approveDraft: async () => false,
    stopDraft: async () => {},
    answerFollowUp: async () => null,
    idle: async () => {},
  }
  return setup
}

// pieces that make leads, and how many of them the preview shows after a reload
const PREVIEW_LEADS = 5

const STATUS_CACHE = 'crm-flow-setup-status'
const DRAFT_CACHE = 'crm-flow-setup-draft'

/*
 * Back to the welcome from guided Setup or the setup chat. The cached status
 * takes the cleared mode at once, so the next Flow setup draws the welcome, not
 * guided Setup or the chat; its own fetch then refreshes the rest.
 */
export async function reopenWelcome() {
  const progress = await call('crm.api.setup.reopen_welcome')
  getCachedResource(STATUS_CACHE)?.setData(
    (data) => data && { ...data, ...progress },
  )
}

// the describe card is open or done, and Channels not answered yet
function isDescribeRun(steps, completed) {
  if (steps.channels || completed) return false
  return (
    steps.describe === 'done' ||
    getNextPieceKey(steps, { completed }) === 'describe'
  )
}

function hasEmailSignIn() {
  return new URLSearchParams(window.location.search).has('email_oauth')
}

/* Guided Setup's step to open: the first one the Flow path has not covered. */
export function getGuidedStep(steps) {
  if (window.needs_password_setup) return undefined
  if (!steps.email) return 'connect_email'
  if (!steps.import) return 'bring_leads'
  return 'invite_team'
}

function seedPreview(preview, data) {
  const brand = data.brand ?? {}
  preview.brand.name ||= brand.brand_name ?? ''
  preview.brand.logo ||= brand.brand_logo ?? ''
  preview.brand.favicon ||= brand.favicon ?? ''
  if (!preview.stages.length) {
    const stages = getSavedStages(data)
    preview.stages = getBoard(getSavedChips(stages.open), stages)
  }
  for (const key of Object.keys(LISTS))
    preview.lists[key] ??= getSavedRows(data, key)
  if (!preview.invites.length) {
    preview.invites = (data.invitations ?? []).map((row) => ({
      email: row.email,
      role: row.role,
    }))
  }
}

function toPreviewLead(lead) {
  return {
    name: lead.lead_name,
    organization: lead.organization,
    source: lead.source,
    status: lead.status,
    owner: lead.lead_owner,
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function showError(error) {
  toast.error(error?.messages?.[0] || __('Could not save. Try again.'))
}
