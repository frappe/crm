import { call } from 'frappe-ui'
import { computed, watch } from 'vue'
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
 * `answer` sends a typed message and waits for the reply, `settle` closes the
 * fill of a piece that ended, `retry` checks that Flow is back. Flow fills
 * the open piece through `fill_piece`; the piece's own button saves. On the
 * describe-first path it asks back through `ask_follow_up` (`asking`), and the
 * describe piece answers with `answerFollowUp`, and approves Flow's draft with
 * `approveDraft` (`stopDraft` stops it).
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
  // a finished piece's fill being closed: the next message waits for it
  let closing = Promise.resolve()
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
    if (failedRow) await rewindBefore(failedRow)
    // a step Flow is told nothing about (the describe card) gets no "doesn't fit" line
    const isTold = getPieceState(step, preview) !== null
    return takeTurn(() => sendTurn(text, withContext(text, step, preview)), {
      isTold,
    })
  }

  /* The follow-up card's answer to the waiting question: { answer } or { skipped: true }. */
  async function answerFollowUp(payload) {
    await untilIdle()
    if (!asking.value)
      throw new SetupAgentError(__('No question is waiting'), 'request')
    // Try again of a later typed message must not rewind to before an earlier one
    sentRow = null
    return takeTurn(() =>
      answerPaused((entry) =>
        isFollowUp(entry)
          ? JSON.stringify(payload)
          : JSON.stringify({ filled: false }),
      ),
    )
  }

  async function takeTurn(send, { isTold = false } = {}) {
    turn = { lines: [], filled: false, isTold }
    try {
      const since = Date.now()
      await send()
      const reply = await untilSettled(since)
      return { text: reply, lines: getTurnLines(reply) }
    } finally {
      turn = null
    }
  }

  // a question or a draft waiting on the describe card is the turn's answer, with no line
  function getTurnLines(reply) {
    const lines = [...turn.lines]
    if (reply.trim() || isPausedOn(isDescribeCall)) return lines
    if (turn.filled)
      lines.push(__('I filled it in below. Check it, then save.'))
    else if (!lines.length && turn.isTold)
      lines.push(__("That doesn't fit this step. Use the piece below."))
    return lines
  }

  // A run waiting on fill_piece takes the message as the call's answer; one waiting on a follow-up, as its answer.
  async function sendTurn(text, message) {
    if (chat.state.status === 'working')
      throw new SetupAgentError(__('Flow is still busy'), 'request')
    if (!isPaused()) {
      return chat.ask(text, { followUp: Boolean(chat.state.session), message })
    }
    await answerPaused((entry) =>
      JSON.stringify(
        isFollowUp(entry) ? { answer: text } : { filled: false, message },
      ),
    )
  }

  async function answerPaused(getAnswer) {
    chat.state.answer = ''
    try {
      await answerAll(getAnswer)
    } catch (error) {
      throw new SetupAgentError(errorText(error), 'request')
    }
  }

  /* The follow-up question Flow waits on: { id, question, choices, number, total }. CRM adds Something else. */
  const asking = computed(() => {
    const entry = isPaused() && chat.state.approval.calls.find(isFollowUp)
    if (!entry) return null
    const { question, choices, number, total } = getArgs(entry)
    const labels = (Array.isArray(choices) ? choices : [])
      .map((choice) => String(choice ?? '').trim())
      .filter((choice) => choice && !/^something else$/i.test(choice))
    return {
      id: entry.id,
      question: String(question ?? ''),
      choices: labels,
      number: number || 1,
      total: total || 1,
    }
  })

  /* Flow drafted the setup and waits for its approval (draft_setup). */
  const drafting = computed(() => isPausedOn(isDraftSetup))

  /*
   * The piece ended (saved, skipped or kept) and CRM said so. A fill waiting for it is closed
   * with no model turn; a fill for another step waits for that step.
   */
  function settle(key) {
    const isFor = (entry) =>
      isFillFor(key)(entry) || (key === 'describe' && isDescribeCall(entry))
    if (!isPausedOn(isFor)) return
    closing = chat
      .cancelApproval()
      .catch((error) => console.warn('Flow did not close the fill', error))
  }

  /*
   * The describe card approves Flow's waiting draft_setup: its tool writes the draft.
   * True once Flow's run ends; false when it fails or nothing was waiting.
   */
  async function approveDraft() {
    if (!isPausedOn(isDraftSetup)) return false
    try {
      await takeTurn(() => chat.approveAll())
      return true
    } catch (error) {
      console.warn('Flow could not draft the setup', error)
      return false
    }
  }

  /* Stop on the drafting rows: the run stops, or the waiting draft is closed. */
  async function stopDraft() {
    if (isPaused()) return settle('describe')
    await chat.stop()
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

  function isPausedOn(match) {
    return isPaused() && chat.state.approval.calls.some(match)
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
    await closing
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

  return {
    chat,
    answer,
    answerFollowUp,
    asking,
    drafting,
    approveDraft,
    stopDraft,
    settle,
    retry,
    idle: untilIdle,
    dispose,
  }
}

/* What the open piece holds now, from the preview drafts (its step's `toFlow`); null for a step Flow is not told about. */
export function getPieceState(key, preview) {
  const piece = getPiece(key)
  return piece ? piece.toFlow(preview) : {}
}

/* The typed message with the open step and its piece, for Flow to read first. */
export function withContext(text, step, preview) {
  const state = step ? getPieceState(step, preview) : null
  if (!state) return text
  const piece = JSON.stringify(state)
  return `Context: the open setup step is "${step}". Its piece holds ${piece}.\n\n${text}`
}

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

function isFollowUp(entry) {
  return /(^|__|\/)ask_follow_up$/.test(entry.name || '')
}

function isDraftSetup(entry) {
  return /(^|__|\/)draft_setup$/.test(entry.name || '')
}

// the describe-first tools (crm/setup/draft_tool.py)
function isDescribeCall(entry) {
  return isFollowUp(entry) || isDraftSetup(entry)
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
