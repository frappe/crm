import { ProblemLog } from './core/problems'
import { schemaJson } from './schema'

/** Every page script problem of this session; `window.crm.scripts.problems()` reads it. */
export const problemLog = new ProblemLog({
  levels: schemaJson.problems,
  prefix: 'CRM page script',
})

if (typeof window !== 'undefined') {
  window.crm = window.crm || {}
  window.crm.scripts = {
    problems: (script = null) => problemLog.list(script),
    clearProblems: () => problemLog.clear(),
  }
}

/** A report function that tags each problem with its script. */
export function reporterFor(script) {
  return (problem) => problemLog.report({ ...problem, script })
}

/**
 * Whether a CRM Form Script row is known to be the site's own: it has an
 * `is_standard` value and it is off. A row cached before `is_standard` was
 * read has no value, so it is not known.
 */
export function isSiteScriptRow(row) {
  return Boolean(row) && Object.hasOwn(row, 'is_standard') && !row.is_standard
}

// one warning per old-format script per session
const warnedScripts = new Set()

/** Warn once that a class, setupForm or setupList script uses the old format. */
export function warnOldFormat(script, kind = 'class') {
  if (warnedScripts.has(script)) return
  warnedScripts.add(script)
  console.warn(
    `CRM Script: "${script}" is a ${kind} script, which is deprecated. It keeps working; write new scripts as page scripts (export default { ... }).`,
  )
}
