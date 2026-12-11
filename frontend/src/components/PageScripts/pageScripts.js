import { problemLog } from '@/pageScripts/problems'
import { reactive } from 'vue'

/** The source a new page script starts with. */
export const NEW_SCRIPT = 'export default {\n}\n'

// the gap reorder_scripts leaves between two rows' priorities
const PRIORITY_STEP = 10
// what the page reports when it skipped a row: it did not compile, or exported no object
const LOAD_CODES = new Set(['syntax', 'wrong_shape'])
const recordSources = import.meta.glob(
  '../../../../crm/crm_pages/doctypes/*/record.{js,ts}',
  {
    query: '?raw',
    import: 'default',
  },
)

/**
 * What this session changed, per doctype: `changed` until the page reloads (a
 * page runs its scripts once, as it opens), and the rows saved since, whose
 * load error is stale.
 */
const sessionChanges = reactive({})

export function getSessionChanges(doctype) {
  sessionChanges[doctype] ||= { changed: false, saved: [] }
  return sessionChanges[doctype]
}

/** `names` with `name` moved to the top (it wins) or to the bottom. */
export function moveName(names, name, to) {
  const others = names.filter((other) => other !== name)
  return to === 'top' ? [name, ...others] : [...others, name]
}

/**
 * The rows with the priorities reorder_scripts gives them, as ScriptRows.reorder
 * does: the last row gets 10, each row above it 10 more, so the first wins.
 */
export function withPriorities(rows) {
  return rows.map((row, index) => ({
    ...row,
    priority: (rows.length - index) * PRIORITY_STEP,
  }))
}

/** Why the open page skipped the row called `name` when it loaded, or null. */
export function getLoadError(name, problems = problemLog.list(name)) {
  const problem = problems.find(
    (p) =>
      p.level === 'error' &&
      !p.path &&
      (LOAD_CODES.has(p.code) || p.message?.startsWith('could not load')),
  )
  return problem ? problem.message.replace(/^could not load: /, '') : null
}

/** A name for a copy of `name` that no row in `names` has. */
export function getCopyName(name, names) {
  const taken = new Set(names)
  let copy = __('{0} (copy)', [name])
  for (let number = 2; taken.has(copy); number++) {
    copy = __('{0} (copy {1})', [name, number])
  }
  return copy
}

/** The line under the editor that says what blocks a save. */
export function getProblemNote(problems) {
  const errors = problems.filter((p) => p.level === 'error').length
  if (!errors) return ''
  const fix =
    errors === 1
      ? __('Fix 1 error to save.')
      : __('Fix {0} errors to save.', [errors])
  return problems.length > errors
    ? `${fix} ${__('Warnings do not block saving.')}`
    : fix
}

/**
 * The editor's save line: it saves on its own, so it says where that stands. `pending` is
 * a change that will save once its check is done; `failed` is the last save's error.
 */
export function getSaveStatus({ saving, pending, failed, hasName, hasErrors }) {
  if (failed) return { text: __('Not saved: {0}', [failed]), error: true }
  if (hasErrors) return { text: __('Not saved: fix the errors'), error: true }
  // a new script starts with no name: that is a next step, not an error
  if (!hasName) return { text: __('Not saved: add a name') }
  if (saving || pending) return { text: __('Saving…') }
  return { text: __('Saved') }
}

/** CodeMirror diagnostics for the problems that name a line of `doc`. */
export function getDiagnostics(doc, problems) {
  return problems
    .filter((problem) => problem.line)
    .map((problem) => {
      const line = doc.line(Math.min(Math.max(problem.line, 1), doc.lines))
      return {
        from: line.from,
        to: line.to,
        severity: problem.level === 'error' ? 'error' : 'warning',
        message: problem.message,
      }
    })
}

/** A loader for the source of CRM's own record file of `doctype`, or null when it has none. */
export function getRecordSourceLoader(doctype, sources = recordSources) {
  const slug = doctype.toLowerCase().replaceAll(' ', '_')
  const base = `../../../../crm/crm_pages/doctypes/${slug}/record`
  return sources[`${base}.js`] || sources[`${base}.ts`] || null
}
