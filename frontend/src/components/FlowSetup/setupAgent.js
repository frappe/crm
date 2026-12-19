import { call } from 'frappe-ui'
import { watch } from 'vue'
import { SETUP_AGENT, createFlowChat } from '@/components/FlowChat/askFlow'
import { getPiece, getSection } from './steps'

export const FIRST_EVENT_TIMEOUT = 20_000
// a run that has started but goes quiet this long is stuck
export const SILENCE_TIMEOUT = 90_000
// Flow can't reach the AI: guided Setup takes over. Any other kind is retried first.
export const DOWN_KINDS = [
  'auth',
  'transport',
  'timeout',
  'overloaded',
  'request',
]

export class SetupAgentError extends Error {
  constructor(message, kind) {
    super(message)
    this.kind = kind
  }

  get isDown() {
    return DOWN_KINDS.includes(this.kind)
  }
}

/*
 * The setup chat with Flow's crm/setup agent, behind the shell's seams:
 * `answer` sends a typed message and waits for the reply, `settle` tells Flow
 * how the piece it filled ended, `retry` checks that Flow is back. Flow fills
 * the open piece through `fill_piece`; the piece's own button saves.
 */
export function createSetupAgent(
  setup,
  { timeout = FIRST_EVENT_TIMEOUT, silence = SILENCE_TIMEOUT } = {},
) {
  const { state } = setup
  let lastEventAt = 0
  // the typed turn in flight: what CRM has to say about it
  let turn = null
  // a session made for a first message whose start failed: Try again reuses it
  let newSession = null
  // the last typed message as Flow logged it: Try again branches from before it
  let sentRow = null
  let opening = Promise.resolve()
  // fill_piece calls: the open piece each one filled, and those CRM said "not open" to
  const filled = new Map()
  const told = new Set()
  const waits = new Set()

  const chat = createFlowChat({ onRow: noteEvent, startChat })

  async function startChat(message) {
    newSession ??= (
      await call('frappe.flow.api.create_session', {
        agent: SETUP_AGENT,
        approval_mode: 'Ask',
      })
    ).name
    const session = newSession
    // stored first: a reload resumes the session
    await call('crm.api.setup.start_setup', {
      setup_mode: 'flow',
      flow_session: session,
    })
    await call('frappe.flow.api.run', { session, message })
    newSession = null
    return { session }
  }

  /*
   * Sends one typed message; returns Flow's reply and CRM's lines about it.
   * `again` is Try again after a failure: a message Flow already logged is not sent twice.
   */
  async function answer(text, { step, preview, again = false }) {
    await untilIdle()
    const failedRow = again ? sentRow : null
    sentRow = null
    turn = { lines: [], filled: false }
    try {
      if (failedRow) await rewindBefore(failedRow)
      const since = Date.now()
      await sendTurn(text, withContext(text, step, preview))
      const reply = await untilSettled(since)
      const lines = [...turn.lines]
      if (!reply.trim() && turn.filled)
        lines.push(__('I filled it in below. Check it, then save.'))
      else if (!reply.trim() && !lines.length)
        lines.push(__("That doesn't fit this step. Use the piece below."))
      return { text: reply, lines }
    } finally {
      turn = null
    }
  }

  // A run waiting on fill_piece takes the message as the call's answer.
  async function sendTurn(text, message) {
    if (chat.state.status === 'working')
      throw new SetupAgentError(__('Flow is still busy'), 'request')
    if (!isPaused()) {
      return chat.ask(text, { followUp: Boolean(chat.state.session), message })
    }
    chat.state.answer = ''
    try {
      await answerAll(() => JSON.stringify({ filled: false, message }))
    } catch (error) {
      throw new SetupAgentError(errorText(error), 'request')
    }
  }

  /*
   * The piece ended (saved, skipped or kept). A fill waiting for it gets the outcome and
   * Flow carries on in the background; a fill for another step waits for that step.
   */
  function settle(key, outcome) {
    if (!isPaused() || !chat.state.approval.calls.some(isFillFor(key))) return
    const saved = outcome.saved ?? getPieceState(key, setup.setupPreview)
    answerAll((entry) =>
      JSON.stringify(getOutcome(entry, key, outcome, saved)),
    ).catch((error) => console.warn('Flow did not take the outcome', error))
  }

  /*
   * The failed message leaves the chat, so the resent one is its only copy. As
   * Flow's own Rewind: branch from the entry before the message's run_started.
   * A refused rewind (the run is still stopping) sends it anyway.
   */
  async function rewindBefore(row) {
    try {
      await call('frappe.flow.api.rewind', {
        session: chat.state.session,
        target_seq: Math.max((row.parent_seq ?? 1) - 1, 0),
      })
    } catch (error) {
      console.warn('Flow did not rewind the failed message', error)
    }
  }

  /* Try again with no message to resend: Flow is back if it is enabled. */
  async function retry() {
    return Boolean(await call('frappe.flow.api.is_enabled'))
  }

  function isPaused() {
    return chat.state.status === 'needs_you' && Boolean(chat.state.approval)
  }

  // answerApproval sends the batch once every call has an answer
  async function answerAll(getAnswer) {
    const calls = chat.state.approval.calls
    await Promise.all(
      calls.map((entry) => chat.answerApproval(entry.id, getAnswer(entry))),
    )
  }

  // a reload's session is read, and a background run (after `settle`) ends, first
  async function untilIdle() {
    await opening
    if (chat.state.status !== 'working') return
    await untilSettled(Date.now(), { firstEvent: false }).catch(() => {})
  }

  /*
   * The turn's reply once the run ends or waits. Fails on run_error, on no event within
   * `timeout` of sending, or on `silence` with no event after the run started.
   */
  function untilSettled(since, { firstEvent = true } = {}) {
    return new Promise((resolve, reject) => {
      let stop = null
      let ended = false
      const timer = setInterval(() => {
        const started = lastEventAt >= since || !firstEvent
        const quiet = Date.now() - Math.max(since, lastEventAt)
        if (quiet >= (started ? silence : timeout)) giveUp()
      }, 1000)
      const cancel = () =>
        end(() => reject(new SetupAgentError(__('Setup closed'), 'request')))
      waits.add(cancel)
      // the first check runs at once: a fast run can end before this is reached
      stop = watch(() => chat.state.status, onStatus, { immediate: true })
      if (ended) stop()

      function onStatus(status) {
        if (status === 'error') {
          const { error, errorKind } = chat.state
          end(() => reject(new SetupAgentError(error, errorKind || 'unknown')))
        } else if (status === 'answered' || status === 'needs_you') {
          showFills()
          end(() => resolve(chat.state.answer || ''))
        }
      }
      function end(finish) {
        ended = true
        waits.delete(cancel)
        clearInterval(timer)
        stop?.()
        finish()
      }
    })
  }

  // the run is stopped and marked failed, so the next message is not refused as busy
  function giveUp() {
    chat.stop()
    Object.assign(chat.state, {
      status: 'error',
      error: __('Flow did not answer in time'),
      errorKind: 'timeout',
      label: '',
    })
  }

  // streamed text and tool lines count as events too; they carry no log row
  function noteEvent(row) {
    lastEventAt = Date.now()
    if (turn && row?.type === 'user_message' && !row.subagent_id) sentRow = row
  }
  const stopLive = watch(
    () => [chat.state.answer, chat.state.label],
    ([answer, label]) => {
      if (answer || (label && label !== __('Working'))) noteEvent()
    },
  )

  /*
   * A fill_piece for the open step prefills it, again whenever that step reopens; one
   * for another step waits for it, and the typed turn says so once.
   */
  function showFills() {
    if (!isPaused()) return
    for (const entry of chat.state.approval.calls) {
      if (!isFillPiece(entry)) continue
      const { step, values, path } = getArgs(entry)
      if (step === state.open?.key) {
        // an empty fill would only wipe what the user picked
        if (filled.get(entry.id) === state.open || isEmptyFill(values, path))
          continue
        setup.fillPiece(step, values ?? {}, path ?? null)
        filled.set(entry.id, state.open)
        if (turn) turn.filled = true
      } else if (turn && !told.has(entry.id)) {
        told.add(entry.id)
        turn.lines.push(getNotOpenLine(step, state.steps))
      }
    }
  }
  const stopFills = watch(() => [chat.state.approval, state.open], showFills)

  // a reload picks the stored session up again, with any fill still waiting
  const stopResume = watch(
    () => setup.status.data?.setup_flow_session,
    (session) => {
      const busy = chat.state.session || chat.state.status === 'working'
      if (session && !busy) opening = chat.openChat(session)
    },
    { immediate: true },
  )

  function dispose() {
    stopLive()
    stopFills()
    stopResume()
    for (const cancel of [...waits]) cancel()
    chat.dispose()
  }

  return { chat, answer, settle, retry, dispose }
}

/* What the open piece holds now, from the preview drafts. */
export function getPieceState(key, preview) {
  switch (key) {
    case 'website':
      return { brand_name: preview.brand.name }
    case 'channels':
      return { channels: [...preview.channels] }
    case 'form':
      return { title: preview.form.title, fields: [...preview.form.fields] }
    case 'team':
      return { invites: preview.invites.map((row) => ({ ...row })) }
    case 'owners':
      return { mode: preview.owners.mode, users: [...preview.owners.users] }
    case 'pipeline':
      return {
        deal_stages: preview.stages
          .filter((stage) => !stage.closed)
          .map((stage) => stage.label),
      }
    default:
      return {}
  }
}

/* The typed message with the open step and its piece, for Flow to read first. */
export function withContext(text, step, preview) {
  if (!step) return text
  const piece = JSON.stringify(getPieceState(step, preview))
  return `Context: the open setup step is "${step}". Its piece holds ${piece}.\n\n${text}`
}

/* The answer to a fill_piece call once the open piece ends. Never the bare word "Approve". */
export function getOutcome(entry, key, { status }, saved) {
  if (!isFillFor(key)(entry)) return { filled: false, reason: NOT_OPEN }
  if (status === 'done') return { filled: true, saved, next: DONT_REFILL }
  if (status === 'skipped')
    return { filled: false, skipped: true, next: DONT_REFILL }
  return { filled: false, kept: true, next: DONT_REFILL }
}

// the model reads any answer but "Approve" as "change it": say the piece is finished
const NOT_OPEN = 'That step was not open. CRM opens it in turn.'
const DONT_REFILL =
  'The user finished this piece with its own button. Do not call fill_piece for it again. Reply in one short sentence, or not at all.'

export function getNotOpenLine(step, steps) {
  const piece = getPiece(step)
  if (!piece) return __("That isn't a setup step.")
  const label = piece.label?.() ?? getSection(piece.section).label()
  if (steps[step])
    return __('{0} is already set. Press Change on it to edit it.', [label])
  return __("That's for {0}. We'll come to it in turn.", [label])
}

function isFillPiece(entry) {
  return /(^|__|\/)fill_piece$/.test(entry.name || '')
}

function isEmptyFill(values, path) {
  const isEmpty = (value) =>
    value == null ||
    value === '' ||
    (typeof value === 'object' && !Object.keys(value).length)
  return !path && Object.values(values ?? {}).every(isEmpty)
}

function isFillFor(key) {
  return (entry) => isFillPiece(entry) && getArgs(entry).step === key
}

function getArgs(entry) {
  return entry.args || entry.arguments || {}
}

function errorText(error) {
  return error?.messages?.[0] || error?.message || __('Could not reach Flow')
}
