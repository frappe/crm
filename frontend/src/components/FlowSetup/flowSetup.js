import { call, createResource, toast } from 'frappe-ui'
import { computed, reactive, watch } from 'vue'
import { SECTIONS, getNextPieceKey, getPiece, isSectionDone } from './steps'

/*
 * The Flow-led setup's state: the transcript, the open piece and the step
 * statuses. CRM drives the steps; the server keeps the statuses. Pieces save
 * through CRM APIs, then call `finishPiece`. FlowSetup.vue makes one with
 * `createFlowSetup` and provides it as 'flowSetup'.
 */
export function createFlowSetup({ onGuided }) {
  const status = createResource({
    url: 'crm.api.setup.get_setup_status',
    method: 'GET',
    cache: 'crm-flow-setup-status',
    auto: true,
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
    busy: false,
    typing: false,
    // Flow cannot reach the AI: retry, or guided Setup at the next undone step
    down: false,
    // guided Setup took over; it happens once
    handedOver: false,
  })

  // Pieces write drafts here; the preview only reads it (shape: crm#4295).
  const setupPreview = reactive({
    brand: { name: '', logo: '', favicon: '' },
    channels: [],
    leads: [],
    form: { title: '', fields: [] },
    invites: [],
    owners: { mode: '', users: [] },
    region: 'website',
  })

  // statuses this page saved: a cached or in-flight GET cannot undo them
  const saved = {}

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
  function add(kind, text, section) {
    state.messages.push({ id: ++lastId, kind, text, section })
  }

  function openPiece(key, { lines, change = false, resume = null } = {}) {
    const section = getPiece(key).section
    for (const text of lines ?? getPiece(key).ask()) add('flow', text, section)
    state.open = { key, change, resume, prefill: null, path: null }
    setupPreview.region = key
  }

  /* After the welcome, or on a reload mid-setup: folded rows for what is done, then the next piece. */
  function enterChat({ greet }) {
    state.phase = 'chat'
    for (const section of SECTIONS) {
      if (isSectionDone(section.key, state.steps)) add('ok', '', section.key)
    }
    // back from a mailbox sign-in started from Change: the email piece takes the result
    if (!greet && hasEmailSignIn() && state.steps.email) {
      return openPiece('email', {
        lines: [getPiece('email').change()],
        change: true,
        resume: getNextPieceKey(state.steps),
      })
    }
    const next = getNextPieceKey(state.steps)
    const first = greet
      ? __(
          "I'll set up your CRM with you. For each part I'll explain it in a line, then set it up.",
        )
      : __("Welcome back. Let's carry on where you left off.")
    openPiece(next, { lines: [first, ...getPiece(next).ask()] })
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
    enterChat({ greet: true })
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

  /*
   * A piece is saved or skipped. `steps` marks other steps too, such as the
   * branches Channels did not pick; `queue` opens these pieces next.
   */
  async function finishPiece(
    key,
    { line, status: pieceStatus = 'done', steps = {}, queue } = {},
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
    if (line) add('ok', line, getPiece(key).section)
    if (queue)
      state.queue = queue.filter((next) => state.steps[next] !== 'done')
    else state.queue = state.queue.filter((next) => next !== key)
    status.reload()
    openAfter(change ? resume : null)
    return true
  }

  /* A piece's own line in its step: the question it asked, what the user picked. */
  function say(kind, text) {
    add(kind, text, openSection.value)
  }

  function skipPiece(key, line) {
    return finishPiece(key, { line, status: 'skipped' })
  }

  /* The piece's own status goes last: if an earlier one fails, the piece stays open. */
  async function saveSteps(key, pieceStatus, extra) {
    const statuses = [...Object.entries(extra), [key, pieceStatus]]
    for (const [step, value] of statuses) {
      if (step === 'ready') continue
      const result = await call('crm.api.setup.set_step', {
        step,
        status: value,
      })
      saved[step] = value
      state.steps = result.setup_steps
    }
  }

  function openAfter(resume) {
    const next = state.queue[0] ?? getNextPieceKey(state.steps)
    if (resume && next === resume) {
      return openPiece(next, { lines: [getPiece(next).back()] })
    }
    openPiece(next)
  }

  /* Change on a done step: its piece opens again at the bottom, prefilled by the piece itself. */
  function startChange(pieceKey) {
    const entry = getPiece(pieceKey)
    const isOpen = state.open?.key === pieceKey
    if (state.busy || !entry?.change || isOpen || !isDone(entry.section)) return
    const resume = state.open?.change ? state.open.resume : state.open?.key
    openPiece(pieceKey, { lines: [entry.change()], change: true, resume })
  }

  function cancelChange() {
    if (!state.open?.change) return
    add('me', __('Keep it as it was'), openSection.value)
    openAfter(state.open.resume)
  }

  /* Typed text goes to Flow through `answer`, which crm#4313 fills; it returns Markdown or nothing. */
  async function send(text) {
    if (!text || state.down || state.typing) return false
    add('me', text, openSection.value)
    state.typing = true
    try {
      const reply = await setup.answer(text, {
        step: state.open?.key,
        preview: setupPreview,
      })
      if (reply) add('answer', reply, openSection.value)
    } catch (error) {
      console.error('Flow could not answer', error)
      state.down = true
    } finally {
      state.typing = false
    }
    return true
  }

  /* Flow fills the open piece from what the user typed (crm#4313's `fill_piece`). */
  function fillPiece(key, values, path = null) {
    if (state.open?.key !== key) openPiece(key)
    Object.assign(state.open, { prefill: values, path })
  }

  async function tryAgain() {
    if (state.typing) return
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
    seedPreview(setupPreview, data)
    if (data.setup_mode === 'guided') return handOver()
    if (data.setup_mode === 'flow' && state.phase !== 'chat') {
      state.started = true
      return enterChat({ greet: false })
    }
    if (state.phase === 'loading') state.phase = 'welcome'
  }
  watch(() => status.data, load, { immediate: true })

  function handOver() {
    if (state.handedOver) return
    state.handedOver = true
    onGuided(getGuidedStep(state.steps))
  }

  const setup = {
    status,
    state,
    setupPreview,
    openSection,
    isDone,
    startWithFlow,
    setUpMyself,
    finishPiece,
    skipPiece,
    say,
    startChange,
    cancelChange,
    send,
    fillPiece,
    tryAgain,
    // seams crm#4313 replaces
    answer: async () => null,
    retry: async () => true,
  }
  return setup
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
  if (!preview.invites.length) {
    preview.invites = (data.invitations ?? []).map((row) => ({
      email: row.email,
      role: row.role,
    }))
  }
}

function showError(error) {
  toast.error(error?.messages?.[0] || __('Could not save. Try again.'))
}
