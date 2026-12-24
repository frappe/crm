/**
 * Pure expression evaluation helpers.
 * Extracted from utils/index.js to be independently importable
 * without pulling in UI dependencies (icons, components, etc.).
 */

export function _eval(code, context = {}) {
  let variable_names = Object.keys(context)
  let variables = Object.values(context)
  try {
    return compileExpression(code, variable_names)(...variables)
  } catch (error) {
    console.log('Error evaluating the following expression:')
    console.error(code)
    throw error
  }
}

/** A function of `names` that returns the expression's value. */
export function compileExpression(code, names) {
  return new Function(...names, `let out = ${code}; return out`)
}

export function evaluateDependsOnValue(expression, doc) {
  if (!expression) return true
  if (!doc) return true

  let out

  if (typeof expression === 'boolean') {
    out = expression
  } else if (typeof expression === 'function') {
    out = expression(doc)
  } else if (expression.substr(0, 5) == 'eval:') {
    try {
      out = _eval(expression.substr(5), { doc })
    } catch {
      out = true
    }
  } else {
    let value = doc[expression]
    if (Array.isArray(value)) {
      out = !!value.length
    } else {
      out = !!value
    }
  }

  return out
}

export function evaluateExpression(expression, doc, parent) {
  if (!expression) return false
  if (!doc) return false

  let out
  if (typeof expression === 'boolean') {
    out = expression
  } else if (typeof expression === 'function') {
    out = expression(doc)
  } else if (expression.substr(0, 5) == 'eval:') {
    try {
      out = _eval(expression.substr(5), { doc, parent })
      if (parent && parent.istable && expression.includes('is_submittable')) {
        out = true
      }
    } catch {
      out = true
    }
  } else {
    let value = doc[expression]
    if (Array.isArray(value)) {
      out = !!value.length
    } else {
      out = !!value
    }
  }

  return out
}
