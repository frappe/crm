const EXPORT_DEFAULT = /^[ \t]*export\s+default\b/m
const RESULT = '__pageScript__'

/** Whether a script's source is a page script: it has a top-level `export default`. */
export function isPageScriptSource(source) {
  if (typeof source !== 'string') return false
  return EXPORT_DEFAULT.test(withoutComments(source))
}

/** Whether a bundled module is a page script: its default export is a plain object. */
export function isPageScriptModule(module) {
  const value = module?.default
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/**
 * The default export of a page script's source. The script has no imports, so
 * it runs as a function body: `export default` becomes a local the body returns.
 * `globals` are the names the body sees, such as `__`.
 */
export function compilePageScript(source, globals = {}) {
  const body = `${source.replace(EXPORT_DEFAULT, `const ${RESULT} =`)}\n;return ${RESULT}`
  const names = Object.keys(globals)
  const run = new Function(...names, body)
  return run(...Object.values(globals))
}

// block comments, and line comments that start a line: enough to find the export
function withoutComments(source) {
  return withoutBlockComments(source).replace(/^[ \t]*\/\/.*$/gm, '')
}

// one pass, so many unclosed `/*` cannot make it slow; an unclosed `/*` stays
function withoutBlockComments(source) {
  let result = ''
  let start = 0
  let opening = source.indexOf('/*')
  while (opening !== -1) {
    const closing = source.indexOf('*/', opening + 2)
    // no later `/*` can close either
    if (closing === -1) break
    result += source.slice(start, opening)
    start = closing + 2
    opening = source.indexOf('/*', start)
  }
  return result + source.slice(start)
}
