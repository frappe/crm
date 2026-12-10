import {
  fillApprovalAnswers,
  recordApprovalAnswer,
  sendApprovalAnswers,
} from '@/components/FlowChat/askFlow'
import { call } from 'frappe-ui'
import { computed, reactive } from 'vue'

const SKILL = 'crm/page-scripts'
const CHECK = 'crm.api.scripts.check_script'
const SAVE = 'crm.api.scripts.save_script'
const POLL_INTERVAL = 1500
// Flow suggests replies a second or two after a run ends; the log is read this many more times
const REPLY_POLLS = 3
// a run ends with one of these; "paused" waits on the user's approval
const ENDED = { done: 'answered', aborted: 'stopped', error: 'error' }

/** What the dialog sends Flow: the page, the script, the request; the skill holds the steps. */
export function getFlowMessage({ doctype, name, script, isNew, request }) {
  const which = isNew
    ? `a new script for the ${doctype} page (doctype "${doctype}")`
    : `the ${doctype} page script with row name "${name}" (doctype "${doctype}")`
  return [
    `From CRM's Page scripts dialog: I am editing ${which}. Follow the ${SKILL} skill (load it once per chat): draft and check; save only when I say so.`,
    'The script now:',
    '```js',
    script.trimEnd(),
    '```',
    request.trim(),
  ].join('\n\n')
}

/** One Flow turn as the dialog shows it: steps, the answer, the draft and how the run ended. */
export function readFlowTurn(entries, doctype) {
  const turn = {
    steps: [],
    answer: '',
    draft: null,
    // the row Flow saved after the user approved it
    saved: null,
    replies: [],
    status: 'working',
    error: '',
  }
  const results = {}
  for (const entry of entries) {
    // a subagent's rows belong to its own run
    if (entry.subagent_id) continue
    if (entry.type === 'tool_result') results[entry.tool_call_id] = entry
  }
  for (const entry of entries) {
    if (entry.subagent_id) continue
    readEntry(turn, entry, results, doctype)
  }
  return turn
}

function readEntry(turn, entry, results, doctype) {
  if (entry.type === 'assistant_message') {
    for (const block of entry.content || []) {
      if (block.type === 'text' && block.text) turn.answer = block.text
      if (block.type === 'tool_call')
        turn.steps.push(readStep(turn, block, results[block.id], doctype))
    }
  } else if (entry.type === 'replies_suggested') {
    turn.replies = entry.replies || []
  } else if (entry.type === 'run_started') {
    // a run goes on after an approval
    turn.status = 'working'
  } else if (entry.type === 'run_error') {
    Object.assign(turn, { status: 'error', error: entry.message || '' })
  } else if (entry.type === 'run_ended' && turn.status !== 'error') {
    turn.status = ENDED[entry.reason] || 'needs_you'
  }
}

// a script API reaches Flow through call_api (`method`) or run_action (`action`)
function readStep(turn, block, result, doctype) {
  const { method, action, args = {} } = block.arguments || {}
  const path = method || action || ''
  const output = result ? parseResult(result) : null
  const step = {
    id: block.id,
    tool: block.name,
    method: path.split('.').pop(),
    done: Boolean(result),
    failed: Boolean(result?.is_error),
    problems: output?.problems?.length || 0,
  }
  if (path === CHECK && args.doctype === doctype && args.script) {
    turn.draft = {
      script: args.script,
      // the name it saves under: a new script's first name, or a rename
      name: args.new_name?.trim() || null,
      problems: output?.problems || [],
      summary: output?.summary || '',
    }
  }
  if (path === SAVE && args.doctype === doctype && output?.saved) {
    turn.saved = {
      rowName: output.name,
      script: args.script,
      enabled: args.enabled ?? null,
    }
  }
  return step
}

function parseResult(result) {
  try {
    return JSON.parse(result.content).result || null
  } catch {
    return null
  }
}

/** A line diff of two scripts, numbered as the new one has them. */
export function getLineDiff(before, after) {
  const old = before.split('\n')
  const next = after.split('\n')
  // lengths of the longest common tail from each pair of lines
  const common = Array.from({ length: old.length + 1 }, () =>
    new Array(next.length + 1).fill(0),
  )
  for (let i = old.length - 1; i >= 0; i--)
    for (let j = next.length - 1; j >= 0; j--)
      common[i][j] =
        old[i] === next[j]
          ? common[i + 1][j + 1] + 1
          : Math.max(common[i + 1][j], common[i][j + 1])

  const lines = []
  let [i, j] = [0, 0]
  while (i < old.length || j < next.length) {
    if (i < old.length && j < next.length && old[i] === next[j]) {
      lines.push({ kind: 'same', text: next[j], number: ++j })
      i++
    } else if (
      i < old.length &&
      (j >= next.length || common[i + 1][j] >= common[i][j + 1])
    ) {
      lines.push({ kind: 'removed', text: old[i++], number: null })
    } else {
      lines.push({ kind: 'added', text: next[j], number: ++j })
    }
  }
  const count = (kind) => lines.filter((line) => line.kind === kind).length
  return { lines, added: count('added'), removed: count('removed') }
}

/** "2 lines added, 1 removed" */
export function getDiffNote({ added, removed }) {
  const addedNote =
    added === 1 ? __('1 line added') : __('{0} lines added', [added])
  const removedNote =
    removed === 1 ? __('1 removed') : __('{0} removed', [removed])
  return `${addedNote}, ${removedNote}`
}

/**
 * A Flow chat for one script: `ask` sends a request with the script, and `turn` is the
 * latest run as it comes in. Flow's log is read on a timer only while a run goes on.
 */
export function useFlowDraft(doctype) {
  const state = reactive({
    session: null,
    question: '',
    entries: [],
    sending: false,
    error: '',
    // the batch of changes Flow waits on: { seq, calls, answers }, as in the palette
    approval: null,
    resuming: false,
  })
  let cursor = 0
  let timer = null
  let replyPolls = 0

  const turn = computed(() => readFlowTurn(state.entries, doctype))
  const status = computed(() => {
    if (state.error) return 'error'
    if (state.sending || state.resuming) return 'working'
    return state.question ? turn.value.status : 'idle'
  })

  async function ask(request, script) {
    const message = getFlowMessage({ doctype, request, ...script })
    Object.assign(state, {
      question: request.trim(),
      entries: [],
      sending: true,
      error: '',
      approval: null,
    })
    try {
      if (state.session) {
        await call('frappe.flow.api.run', { session: state.session, message })
      } else {
        const result = await call('crm.api.home.ask_flow', { message })
        state.session = result.session
      }
      replyPolls = REPLY_POLLS
      poll()
    } catch (error) {
      state.error = error?.messages?.[0] || error?.message || 'failed'
    } finally {
      state.sending = false
    }
  }

  async function poll() {
    clearTimeout(timer)
    const data = await call('frappe.flow.api.entries', {
      session: state.session,
      since: cursor,
      path: 'all',
    }).catch(() => null)
    for (const entry of data?.entries || []) {
      if (entry.seq <= cursor) continue
      cursor = entry.seq
      readLogEntry(entry)
    }
    if (isLogOpen()) timer = setTimeout(poll, POLL_INTERVAL)
  }

  // read on while a run goes, and for a moment after it answers, until its replies come
  function isLogOpen() {
    if (turn.value.status === 'working' || state.resuming) return true
    if (turn.value.status !== 'answered' || turn.value.replies.length)
      return false
    return replyPolls-- > 0
  }

  function readLogEntry(entry) {
    if (entry.type === 'run_started') {
      // a follow-up's log starts with the earlier run's rows the cursor has not passed;
      // a run that goes on after an approval keeps its turn
      if (!state.resuming) state.entries = []
      state.resuming = false
    } else if (entry.type === 'approval_required') {
      state.approval = { seq: entry.seq, calls: entry.calls || [], answers: {} }
    } else if (entry.type === 'run_ended' && entry.reason !== 'paused') {
      state.approval = null
    }
    state.entries.push(entry)
  }

  /** Answers one call of the waiting batch; the batch goes to Flow once all are answered. */
  async function answerApproval(callId, answer) {
    const approval = state.approval
    if (approval && recordApprovalAnswer(approval, callId, answer))
      await resume(approval)
  }

  function approveAll() {
    if (!state.approval) return
    fillApprovalAnswers(state.approval, 'Approve')
    return resume(state.approval)
  }

  async function resume(approval) {
    state.resuming = true
    try {
      await sendApprovalAnswers(state.session, approval)
      state.approval = null
      replyPolls = REPLY_POLLS
      poll()
    } catch (error) {
      state.resuming = false
      throw error
    }
  }

  function stop() {
    if (status.value !== 'working' || !state.session) return
    return call('frappe.flow.api.abort', { session: state.session }).catch(
      () => {},
    )
  }

  // closing the editor stops the run, so Flow does not keep working for no one
  function dispose() {
    clearTimeout(timer)
    stop()
  }

  return {
    state,
    turn,
    status,
    ask,
    stop,
    dispose,
    answerApproval,
    approveAll,
  }
}
