/**
 * A Link field's `link_filters` as condition rows (conditionText's
 * `{ fieldname, operator, value }`), and back. Frappe stores them as JSON
 * text, `[[doctype, fieldname, operator, value], …]`, all of them joined by
 * "and", on the fields of the linked doctype. A filter the rows cannot show
 * (another operator, a computed `eval:` value, a field the doctype lacks)
 * makes the whole text unreadable: `readLinkFilters` gives null and the
 * caller keeps it as it is.
 */
import { MANY, getFieldKind, getOperators, sayRow } from './conditionText'

const OPERATOR_OF = {
  '=': 'eq',
  '!=': 'ne',
  '>': 'gt',
  '<': 'lt',
  '>=': 'gte',
  '<=': 'lte',
  in: 'in',
  'not in': 'nin',
}
const SIGN_OF = Object.fromEntries(
  Object.entries(OPERATOR_OF).map(([sign, operator]) => [operator, sign]),
)
// rows with no value, as Frappe's [operator, value]
const NO_VALUE_FILTERS = {
  set: ['is', 'set'],
  empty: ['is', 'not set'],
  on: ['=', 1],
  off: ['=', 0],
}

/** The stored filters as `{ join: 'and', rows }`; no rows for none, null when rows cannot show them. */
export function readLinkFilters(stored, fields) {
  const filters = parse(stored)
  if (!Array.isArray(filters)) return null
  const rows = filters.map((filter) => readFilter(filter, fields))
  return rows.includes(null) ? null : { join: 'and', rows }
}

function parse(stored) {
  if (!stored) return []
  if (typeof stored !== 'string') return stored
  try {
    return JSON.parse(stored)
  } catch {
    return null
  }
}

function readFilter(filter, fields) {
  if (!Array.isArray(filter) || filter.length < 3) return null
  const [fieldname, sign, value] = filter.length > 3 ? filter.slice(1) : filter
  const field = fields[fieldname]
  if (!field) return null
  const operator = readOperator(field, sign, value)
  if (!operator) return null
  const offered = getOperators(field).map((one) => one.value)
  if (!offered.includes(operator)) return null
  return { fieldname, operator, value: readValue(operator, value) }
}

function readOperator(field, sign, value) {
  if (sign === 'is') return { set: 'set', 'not set': 'empty' }[value] || null
  if (getFieldKind(field) === 'check') return readCheck(sign, value)
  const isComputed = typeof value === 'string' && value.startsWith('eval:')
  return isComputed ? null : OPERATOR_OF[sign] || null
}

// `["is_primary", "=", 1]` reads as "is on"
function readCheck(sign, value) {
  const isOne = String(value) === '1'
  if (!['=', '!='].includes(sign) || !(isOne || String(value) === '0'))
    return null
  return isOne === (sign === '=') ? 'on' : 'off'
}

function readValue(operator, value) {
  if (NO_VALUE_FILTERS[operator]) return ''
  if (!MANY.includes(operator)) return value
  if (Array.isArray(value)) return value
  return String(value)
    .split(',')
    .map((one) => one.trim())
    .filter(Boolean)
}

/** Rows as the stored JSON text on `doctype`; no rows is no filters. */
export function writeLinkFilters(rows, doctype) {
  if (!rows.length) return ''
  return JSON.stringify(
    rows.map(({ fieldname, operator, value }) => [
      doctype,
      fieldname,
      ...(NO_VALUE_FILTERS[operator] || [SIGN_OF[operator], value]),
    ]),
  )
}

/**
 * The stored filters in words: `{ kind: 'empty' }`, `{ kind: 'rules', text }`
 * ("Status is Won and Type is Customer"), or `{ kind: 'code' }` when rows cannot show them.
 */
export function sayLinkFilters(stored, fields, sayValue) {
  const read = readLinkFilters(stored, fields)
  if (!read) return { kind: 'code', text: __('Filters set in code') }
  if (!read.rows.length) return { kind: 'empty', text: '' }
  const text = read.rows
    .map((row) => sayRow(row, fields, sayValue))
    .join(` ${__('and')} `)
  return { kind: 'rules', text }
}
