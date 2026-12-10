import { call } from 'frappe-ui'
import { computed, reactive } from 'vue'

const CONTEXT = 'crm.api.scripts.get_script_context'
const CHECK = 'crm.api.scripts.check_script'
const POLL_INTERVAL = 1500
// a run ends with one of these; "paused" waits on the user's approval
const ENDED = { done: 'answered', aborted: 'stopped', error: 'error' }

/** What the dialog sends Flow: the page, the script, the request, and how the draft comes back. */
export function getFlowMessage({ doctype, name, script, isNew, request }) {
  const which = isNew
    ? `a new script for the ${doctype} page`
    : `the ${doctype} page script "${name}"`
  return [
    `In CRM's Page scripts dialog I am editing ${which}. The script now:`,
    '```js',
    script.trimEnd(),
    '```',
    request.trim(),
    `Write the whole script in the page script format. Use the call_api tool for both APIs. First call ${CONTEXT} with doctype "${doctype}" and view "Form". Check each draft with ${CHECK} (doctype "${doctype}", view "Form", script). The dialog takes the script from your last ${CHECK} call, so check the final draft last. Do not save it: I review the draft and save it myself. Then say what changed in one or two short sentences, without the script: the dialog shows it. If the request is unclear, ask me instead of drafting.`,
  ].join('\n\n')
}

/** One Flow turn as the dialog shows it: steps, the answer, the draft and how the run ended. */
export function readFlowTurn(entries, doctype) {
  const turn = {
    steps: [],
    answer: '',
    draft: null,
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
      problems: output?.problems || [],
      summary: output?.summary || '',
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
  })
  let cursor = 0
  let timer = null

  const turn = computed(() => readFlowTurn(state.entries, doctype))
  const status = computed(() => {
    if (state.error) return 'error'
    if (state.sending) return 'working'
    return state.question ? turn.value.status : 'idle'
  })

  async function ask(request, script) {
    const message = getFlowMessage({ doctype, request, ...script })
    Object.assign(state, {
      question: request.trim(),
      entries: [],
      sending: true,
      error: '',
    })
    try {
      if (state.session) {
        await call('frappe.flow.api.run', { session: state.session, message })
      } else {
        const result = await call('crm.api.home.ask_flow', { message })
        state.session = result.session
      }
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
      // a follow-up's log starts with the earlier run's rows the cursor has not passed
      if (entry.type === 'run_started') state.entries = []
      state.entries.push(entry)
    }
    if (turn.value.status === 'working') timer = setTimeout(poll, POLL_INTERVAL)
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

  return { state, turn, status, ask, stop, dispose }
}
