import { createFlowChat } from '@/components/FlowChat/askFlow'
import { computed, shallowRef, triggerRef } from 'vue'

const SKILL = 'crm/page-scripts'
const CHECK = 'crm.api.scripts.check_script'
const SAVE = 'crm.api.scripts.save_script'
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

/**
 * The latest Flow turn as the dialog reads it from the log: the steps, the draft, the
 * row Flow saved and how the run ended. The turn starts at the last question.
 */
export function readFlowTurn(rows, doctype) {
  const start = rows.findLastIndex((row) => row.type === 'user_message')
  const entries = start < 0 ? rows : rows.slice(start)
  const turn = {
    steps: [],
    draft: null,
    // the row Flow saved after the user approved it
    saved: null,
    status: 'working',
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
    for (const block of entry.content || [])
      if (block.type === 'tool_call')
        turn.steps.push(readStep(turn, block, results[block.id], doctype))
  } else if (entry.type === 'run_started') {
    // a run goes on after an approval
    turn.status = 'working'
  } else if (entry.type === 'run_error') {
    turn.status = 'error'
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
  // an empty script has no lines, not one blank one
  const old = before ? before.split('\n') : []
  const next = after ? after.split('\n') : []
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

// the script steps that worked, then what Flow does now; its searches and retries stay out
const SCRIPT_STEPS = ['get_script_context', 'check_script']

/** The steps a Flow box shows while Flow works: each script step once, as its latest call, then the current one. */
export function getShownSteps(steps) {
  const shown = new Map()
  for (const step of steps)
    if (step.done && !step.failed && SCRIPT_STEPS.includes(step.method))
      shown.set(step.method, step)
  const current = steps.at(-1)
  const now = current && !current.done ? current : { id: 'working' }
  shown.delete(now.method)
  return [...shown.values(), now]
}

/**
 * A Flow chat for one script, on the chat Home and the command palette use: `ask` sends
 * a request with the script, `chat.state` is the chat as the palette shows it, and `turn`
 * is what the dialog reads from Flow's log (steps, the draft, a save). `getMessage`
 * writes what Flow gets from the request and the script; Arrange page has its own.
 */
export function useFlowDraft(doctype, { getMessage = getFlowMessage } = {}) {
  const rows = shallowRef([])
  const chat = createFlowChat({
    onRow: (row) => {
      rows.value.push(row)
      triggerRef(rows)
    },
  })
  const turn = computed(() => readFlowTurn(rows.value, doctype))
  const status = computed(() => {
    const shown = chat.state.status
    if (shown === 'loading') return 'working'
    if (shown === 'answered' && turn.value.status === 'stopped')
      return 'stopped'
    return shown
  })

  function ask(request, script) {
    rows.value = []
    return chat.ask(request, {
      followUp: Boolean(chat.state.session),
      message: getMessage({ doctype, request, ...script }),
    })
  }

  return { chat, state: chat.state, turn, status, ask }
}
