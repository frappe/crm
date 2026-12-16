/**
 * A web form field's conditions (depends_on, mandatory_depends_on,
 * read_only_depends_on), read the way the public form page reads them
 * (crm/templates/includes/crm_form_logic.js) and the server checks them
 * (crm/utils/form_conditions.py).
 *
 * An "eval:" expression is parsed, never run: doc/parent access, literals,
 * comparisons, && || ! and parentheses. Anything else gives the fallback.
 */

const OPERATORS = ['===', '!==', '==', '!=', '<=', '>=', '<', '>']
const NAME = /^[A-Za-z_$][\w$]*/
const NUMBER = /^-?\d+(?:\.\d+)?/
const LITERALS = { true: true, false: false, null: null }

export function truthy(expression, doc, fallback) {
  const text = expression ? String(expression).trim() : ''
  if (!text) return fallback
  try {
    if (text.startsWith('eval:')) {
      return coerce(new Parser(text.slice(5), doc).parse())
    }
    if (text.startsWith('fn:')) return fallback
    return coerce(doc[text])
  } catch {
    return fallback
  }
}

function coerce(value) {
  return Array.isArray(value) ? value.length > 0 : !!value
}

function compare(operator, left, right) {
  switch (operator) {
    case '===':
    case '==':
      return left == right
    case '!==':
    case '!=':
      return left != right
    case '<':
      return left < right
    case '<=':
      return left <= right
    case '>':
      return left > right
    default:
      return left >= right
  }
}

class Parser {
  constructor(source, doc) {
    this.source = source
    this.doc = doc
    this.i = 0
  }

  parse() {
    const value = this.or()
    if (!this.atEnd()) throw new Error('trailing input')
    return value
  }

  atEnd() {
    this.skipSpace()
    return this.i >= this.source.length
  }

  skipSpace() {
    while (/\s/.test(this.source[this.i] || '')) this.i++
  }

  take(token) {
    this.skipSpace()
    if (!this.source.startsWith(token, this.i)) return false
    this.i += token.length
    return true
  }

  match(pattern) {
    const found = pattern.exec(this.source.slice(this.i))
    if (found) this.i += found[0].length
    return found?.[0]
  }

  // the right side is read before combining: `&&` and `||` would skip reading it
  or() {
    let left = this.and()
    while (this.take('||')) {
      const right = this.and()
      left = coerce(left) || coerce(right)
    }
    return left
  }

  and() {
    let left = this.comparison()
    while (this.take('&&')) {
      const right = this.comparison()
      left = coerce(left) && coerce(right)
    }
    return left
  }

  comparison() {
    const left = this.primary()
    const operator = OPERATORS.find((op) => this.take(op))
    return operator ? compare(operator, left, this.primary()) : left
  }

  primary() {
    if (this.take('(')) {
      const value = this.or()
      if (!this.take(')')) throw new Error('expected )')
      return value
    }
    if (!this.source.startsWith('!=', this.i) && this.take('!')) {
      return !coerce(this.primary())
    }
    const quote = this.source[this.i]
    if (quote === '"' || quote === "'") return this.string(quote)
    const number = this.match(NUMBER)
    if (number) return parseFloat(number)
    const name = this.match(NAME)
    if (Object.hasOwn(LITERALS, name)) return LITERALS[name]
    // no globals: only the record is reachable
    if (name !== 'doc' && name !== 'parent') throw new Error('unknown name')
    return this.members(this.doc)
  }

  string(quote) {
    let out = ''
    this.i++
    while (this.i < this.source.length && this.source[this.i] !== quote) {
      if (this.source[this.i] === '\\') this.i++
      out += this.source[this.i++] ?? ''
    }
    this.i++
    return out
  }

  members(base) {
    for (;;) {
      this.skipSpace()
      let key
      if (this.source[this.i] === '.') {
        this.i++
        key = this.match(NAME)
        if (!key) throw new Error('bad member')
      } else if (this.source[this.i] === '[') {
        this.i++
        key = this.or()
        if (!this.take(']')) throw new Error('expected ]')
      } else {
        return base
      }
      base = base == null ? undefined : base[key]
    }
  }
}
