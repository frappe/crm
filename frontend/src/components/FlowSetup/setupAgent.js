import { call } from 'frappe-ui'
import { watch } from 'vue'
import { createFlowChat } from '@/components/FlowChat/askFlow'
import { getPiece, getSection } from './steps'

export const AGENT = 'crm/setup'
export const FIRST_EVENT_TIMEOUT = 20_000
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
  { timeout = FIRST_EVENT_TIMEOUT } = {},
) {
  const { state } = setup
  let lastEventAt = 0
  // fill_piece calls already shown, and what the current turn has to say
  const seen = new Set()
  let turn = { lines: [], filled: false }

  const chat = createFlowChat({
    onRow: () => (lastEventAt = Date.now()),
    startChat,
  })

  async function startChat(message) {
    const { name: session } = await call('frappe.flow.api.create_session', {
      agent: AGENT,
      approval_mode: 'Ask',
    })
    // stored first: a reload resumes the session
    await call('crm.api.setup.start_setup', {
      setup_mode: 'flow',
      flow_session: session,
    })
    await call('frappe.flow.api.run', { session, message })
    return { session }
  }

  /* Sends one typed message; returns Flow's reply and CRM's lines about it. */
  async function answer(text, { step, preview }) {
    await untilIdle()
    turn = { lines: [], filled: false }
    const since = Date.now()
    await sendTurn(text, withContext(text, step, preview))
    const reply = await untilSettled(since)
    const lines = [...turn.lines]
    if (turn.filled && !reply.trim())
      lines.push(__('I filled it in below. Check it, then save.'))
    return { text: reply, lines }
  }

  // A run waiting on fill_piece takes the message as the call's answer.
  async function sendTurn(text, message) {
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

  /* The piece Flow filled is saved, skipped or kept: Flow carries on in the background. */
  function settle(key, outcome) {
    if (!isPaused()) return
    const saved = outcome.saved ?? getPieceState(key, setup.setupPreview)
    answerAll((entry) =>
      JSON.stringify(getOutcome(entry, key, outcome, saved)),
    ).catch((error) => console.warn('Flow did not take the outcome', error))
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

  // a background run (after `settle`) ends before the next message goes
  async function untilIdle() {
    if (chat.state.status !== 'working') return
    await untilSettled(Date.now()).catch(() => {})
  }

  /* The turn's reply once the run ends or waits; fails on run_error or no event in time. */
  function untilSettled(since) {
    return new Promise((resolve, reject) => {
      let stop = null
      let ended = false
      const timer = setInterval(() => {
        if (lastEventAt >= since || Date.now() - since < timeout) return
        chat.stop()
        end(() =>
          reject(
            new SetupAgentError(__('Flow did not answer in time'), 'timeout'),
          ),
        )
      }, 1000)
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
      function end(settle) {
        ended = true
        clearInterval(timer)
        stop?.()
        settle()
      }
    })
  }

  /* Each new fill_piece call prefills the open piece; one for another step gets a CRM line. */
  function showFills() {
    if (!isPaused()) return
    for (const entry of chat.state.approval.calls) {
      if (seen.has(entry.id) || !isFillPiece(entry)) continue
      seen.add(entry.id)
      const { step, values, path } = entry.args || entry.arguments || {}
      if (setup.fillPiece(step, values ?? {}, path ?? null)) turn.filled = true
      else turn.lines.push(getNotOpenLine(step, state.steps))
    }
  }
  const stopFills = watch(() => chat.state.approval, showFills)

  // a reload picks the stored session up again, with any fill still waiting
  const stopResume = watch(
    () => setup.status.data?.setup_flow_session,
    (session) => {
      if (session && !chat.state.session) chat.openChat(session)
    },
    { immediate: true },
  )

  function dispose() {
    stopFills()
    stopResume()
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
  const { step } = entry.args || entry.arguments || {}
  if (!isFillPiece(entry) || step !== key) {
    return {
      filled: false,
      reason: 'That step was not open. CRM opens it in turn.',
    }
  }
  if (status === 'done') return { filled: true, saved }
  if (status === 'skipped') return { filled: false, skipped: true }
  return { filled: false, kept: true }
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

function errorText(error) {
  return error?.messages?.[0] || error?.message || __('Could not reach Flow')
}
