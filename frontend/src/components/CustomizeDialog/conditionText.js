/**
 * Frappe's own condition text (depends_on, mandatory_depends_on,
 * read_only_depends_on) as rows a person can edit, and back. One form is
 * written: `eval:doc.status == "Won"`, `eval:doc.source`, `eval:!doc.source`,
 * rows joined by one `&&` or `||`. That form and a bare fieldname are read;
 * any other text is code, which `readCondition` gives back as null so the
 * caller keeps it as written.
 *
 * `fields` maps fieldname to `{ fieldtype, label }`, as the dialog's state holds them.
 */

const NUMBER_TYPES = ['Currency', 'Int', 'Float', 'Percent']
const CHOICE_TYPES = ['Select', 'Link', 'Autocomplete']

const OPERATORS = {
  choice: ['eq', 'ne', 'in', 'nin', 'set', 'empty'],
  number: ['eq', 'ne', 'gt', 'lt', 'gte', 'lte', 'set', 'empty'],
  date: ['eq', 'ne', 'gt', 'lt', 'set', 'empty'],
  text: ['eq', 'ne', 'set', 'empty'],
  check: ['on', 'off'],
}
/** Operators that take no value, and those that take a list. */
export const NO_VALUE = ['set', 'empty', 'on', 'off']
export const MANY = ['in', 'nin']

const SIGN_OF = { eq: '==', ne: '!=', gt: '>', lt: '<', gte: '>=', lte: '<=' }
const OPERATOR_OF = {
  '==': 'eq',
  '===': 'eq',
  '!=': 'ne',
  '!==': 'ne',
  '>': 'gt',
  '<': 'lt',
  '>=': 'gte',
  '<=': 'lte',
}

/** How a field compares: check, number, date, choice or text. */
export function getFieldKind(field) {
  const type = field?.fieldtype
  if (type === 'Check') return 'check'
  if (NUMBER_TYPES.includes(type)) return 'number'
  if (type === 'Date' || type === 'Datetime') return 'date'
  return CHOICE_TYPES.includes(type) ? 'choice' : 'text'
}

/** The words of an operator for a field: "is", "is after", "is one of". */
export function getOperatorWords(field, operator) {
  const isDate = getFieldKind(field) === 'date'
  if (isDate && operator === 'gt') return __('is after')
  if (isDate && operator === 'lt') return __('is before')
  return {
    eq: __('is'),
    ne: __('is not'),
    in: __('is one of'),
    nin: __('is none of'),
    gt: __('is more than'),
    lt: __('is less than'),
    gte: __('is at least'),
    lte: __('is at most'),
    set: __('is set'),
    empty: __('is empty'),
    on: __('is on'),
    off: __('is off'),
  }[operator]
}

/** The operators a field offers, as Select options. */
export function getOperators(field) {
  return OPERATORS[getFieldKind(field)].map((operator) => ({
    label: getOperatorWords(field, operator),
    value: operator,
  }))
}

// ---- reading

const TOKEN =
  /\s*(?:("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(-?\d+(?:\.\d+)?)|(===|!==|==|!=|>=|<=|&&|\|\||[!<>.,()[\]])|([A-Za-z_$][\w$]*))/y

/** The text as tokens `{ kind, text }`; null when a character fits no token. */
export function tokenize(code) {
  const tokens = []
  TOKEN.lastIndex = 0
  while (TOKEN.lastIndex < code.length) {
    if (!code.slice(TOKEN.lastIndex).trim()) break
    const at = TOKEN.lastIndex
    const match = TOKEN.exec(code)
    if (!match || TOKEN.lastIndex === at) return null
    const [, string, number, sign, word] = match
    if (string !== undefined)
      tokens.push({ kind: 'value', value: unquote(string) })
    else if (number !== undefined)
      tokens.push({ kind: 'value', value: Number(number) })
    else if (sign !== undefined) tokens.push({ kind: 'sign', text: sign })
    else tokens.push({ kind: 'word', text: word })
  }
  return tokens
}

function unquote(literal) {
  const body = literal.slice(1, -1)
  return body.replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_, escaped) => {
    if (escaped.length === 5)
      return String.fromCharCode(parseInt(escaped.slice(1), 16))
    return { n: '\n', t: '\t', r: '\r' }[escaped] ?? escaped
  })
}

/** Walks a token list; each `take` moves on only when the next token matches. */
class Reader {
  constructor(tokens) {
    this.tokens = tokens
    this.at = 0
  }
  get isDone() {
    return this.at >= this.tokens.length
  }
  peek(text) {
    const token = this.tokens[this.at]
    return Boolean(token) && token.kind !== 'value' && token.text === text
  }
  take(text) {
    if (!this.peek(text)) return false
    this.at += 1
    return true
  }
  takeWord() {
    const token = this.tokens[this.at]
    if (token?.kind !== 'word') return null
    this.at += 1
    return token.text
  }
  takeValue() {
    const token = this.tokens[this.at]
    if (token?.kind !== 'value') return undefined
    this.at += 1
    return token.value
  }
  takeSign() {
    const token = this.tokens[this.at]
    if (token?.kind !== 'sign' || !OPERATOR_OF[token.text]) return null
    this.at += 1
    return OPERATOR_OF[token.text]
  }
  /** `doc.<fieldname>`: the fieldname, or null. */
  takeField() {
    if (!this.take('doc') || !this.take('.')) return null
    return this.takeWord()
  }
}

/**
 * The text as `{ join, rows }`, each row `{ fieldname, operator, value }`;
 * `{ join: 'and', rows: [] }` for no text, and null when rows cannot show it.
 */
export function readCondition(text, fields) {
  const raw = (text ?? '').trim()
  if (!raw) return { join: 'and', rows: [] }
  if (/^\w+$/.test(raw)) return readCode(`doc.${raw}`, fields)
  if (!raw.startsWith('eval:')) return null
  return readCode(raw.slice(5), fields)
}

function readCode(code, fields) {
  const tokens = tokenize(code)
  if (!tokens?.length) return null
  const reader = new Reader(tokens)
  const rows = []
  let join = null
  for (;;) {
    const row = readRow(reader, fields)
    if (!row) return null
    rows.push(row)
    if (reader.isDone) return { join: join || 'and', rows }
    const next = reader.take('&&') ? 'and' : reader.take('||') ? 'or' : null
    if (!next || (join && next !== join)) return null
    join = next
  }
}

function readRow(reader, fields) {
  const isNot = reader.take('!')
  if (reader.peek('[')) return readList(reader, fields, isNot)
  const fieldname = reader.takeField()
  const field = fields[fieldname]
  if (!field) return null
  const isCheck = getFieldKind(field) === 'check'
  const operator = isNot ? null : reader.takeSign()
  if (!operator) {
    const isOn = !isNot
    if (isCheck) return row(fieldname, isOn ? 'on' : 'off')
    return row(fieldname, isOn ? 'set' : 'empty')
  }
  const value = reader.takeValue()
  if (value === undefined) return null
  if (isCheck) return readCheck(fieldname, operator, value)
  if (!OPERATORS[getFieldKind(field)].includes(operator)) return null
  return row(fieldname, operator, value)
}

// `doc.is_primary == 1` reads as "is on"
function readCheck(fieldname, operator, value) {
  if (!['eq', 'ne'].includes(operator) || ![0, 1].includes(value)) return null
  const isOn = (value === 1) === (operator === 'eq')
  return row(fieldname, isOn ? 'on' : 'off')
}

// `["Won", "Lost"].includes(doc.status)`
function readList(reader, fields, isNot) {
  reader.take('[')
  const values = []
  while (!reader.take(']')) {
    if (values.length && !reader.take(',')) return null
    const value = reader.takeValue()
    if (value === undefined) return null
    values.push(value)
  }
  if (!reader.take('.') || !reader.take('includes') || !reader.take('('))
    return null
  const fieldname = reader.takeField()
  if (!reader.take(')') || !values.length) return null
  if (getFieldKind(fields[fieldname]) !== 'choice') return null
  return row(fieldname, isNot ? 'nin' : 'in', values)
}

const row = (fieldname, operator, value = '') => ({
  fieldname,
  operator,
  value,
})

// ---- writing

/** Rows as condition text; no rows is no condition. */
export function writeCondition({ join, rows }) {
  if (!rows.length) return ''
  const joint = join === 'or' ? ' || ' : ' && '
  return 'eval:' + rows.map(writeRow).join(joint)
}

function writeRow({ fieldname, operator, value }) {
  const field = `doc.${fieldname}`
  if (operator === 'set' || operator === 'on') return field
  if (operator === 'empty' || operator === 'off') return `!${field}`
  if (MANY.includes(operator)) {
    const list = `[${value.map(writeValue).join(', ')}]`
    return `${operator === 'nin' ? '!' : ''}${list}.includes(${field})`
  }
  return `${field} ${SIGN_OF[operator]} ${writeValue(value)}`
}

const writeValue = (value) =>
  typeof value === 'number' ? String(value) : JSON.stringify(String(value))

/** Whether a row says enough to be written: a field, and a value when its operator takes one. */
export function isRowComplete({ fieldname, operator, value }) {
  if (!fieldname) return false
  if (NO_VALUE.includes(operator)) return true
  return Array.isArray(value) ? value.length > 0 : value !== '' && value != null
}

// ---- saying

const asStored = (field, value) => value

/** A row as words: "Status is Won". `sayValue(field, value)` gives a value's title, such as a user's name. */
export function sayRow(
  { fieldname, operator, value },
  fields,
  sayValue = asStored,
) {
  const field = fields[fieldname]
  const label = field?.label ? __(field.label) : fieldname
  const words = getOperatorWords(field, operator)
  if (NO_VALUE.includes(operator)) return `${label} ${words}`
  const values = Array.isArray(value) ? value : [value]
  const said = values.map((one) => sayValue(field, one)).join(', ')
  return `${label} ${words} ${said}`
}

/**
 * A stored condition in words: `{ kind: 'empty' }` for no text,
 * `{ kind: 'rules', text }` with a sentence, or `{ kind: 'code', text }` as written.
 */
export function sayCondition(text, fields, sayValue = asStored) {
  const read = readCondition(text, fields)
  if (!read) return { kind: 'code', text: String(text).trim() }
  if (!read.rows.length) return { kind: 'empty', text: '' }
  const joint = read.join === 'or' ? __('or') : __('and')
  const sentence = read.rows
    .map((one) => sayRow(one, fields, sayValue))
    .join(` ${joint} `)
  return { kind: 'rules', text: sentence }
}
