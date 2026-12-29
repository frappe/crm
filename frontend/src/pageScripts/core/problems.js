/**
 * The problems page scripts had: `level` (from the schema's `problems`),
 * `path`, `code`, `message`, `known`, plus the `script` they came from. Each
 * problem logs once to the console, in every build.
 */
export class ProblemLog {
  constructor({ levels = {}, prefix = 'Page script', logger = console } = {}) {
    this.levels = levels
    this.prefix = prefix
    this.logger = logger
    this.problems = []
    this.seen = new Set()
  }

  report({ script = '', path = '', code, message, known, error }) {
    const key = [script, path, code, message].join('\u0000')
    if (this.seen.has(key)) return
    this.seen.add(key)
    const level = this.levels[code] || 'error'
    const problem = { level, path, code, message, script }
    if (known) problem.known = known
    this.problems.push(problem)
    const log = level === 'error' ? this.logger.error : this.logger.warn
    log.call(
      this.logger,
      `${this.prefix} ${script}: ${path} ${message}`.trim(),
      ...(error ? [error] : []),
    )
  }

  /** A copy of every problem reported, optionally of one script. */
  list(script = null) {
    return this.problems
      .filter((p) => !script || p.script === script)
      .map((p) => ({ ...p }))
  }

  clear() {
    this.problems = []
    this.seen.clear()
  }
}
