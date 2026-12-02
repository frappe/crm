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
