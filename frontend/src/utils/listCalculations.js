// Footer calculations of a generic list: which a column offers, which the
// server is asked for, and how a result reads. The keys and fieldtypes are
// crm.api.list_calculations' own.
import { formatDate, formatDuration } from '@/utils'

const COMMON_KEYS = ['count', 'empty', 'filled', 'percent_filled']
const NUMBER_KEYS = ['sum', 'average', 'min', 'max']
const DATE_KEYS = ['earliest', 'latest']
const NUMBER_FIELDTYPES = ['Currency', 'Int', 'Float', 'Percent', 'Duration']
const DATE_FIELDTYPES = ['Date', 'Datetime']
const COUNT_KEYS = ['count', 'empty', 'filled']
// a value field of the same type as the formatter reads, for the sum of a column
const VALUE_KEYS = [...NUMBER_KEYS, ...DATE_KEYS]

// standard fields have no docfield in meta; the server knows their types
const STANDARD_FIELDTYPES = {
  name: 'Data',
  owner: 'Link',
  modified_by: 'Link',
  creation: 'Datetime',
  modified: 'Datetime',
}

/** The footer label of a calculation, as the menu and the footer show it. */
export function getCalculationLabel(key) {
  return {
    count: __('Count'),
    empty: __('Empty'),
    filled: __('Filled'),
    percent_filled: __('Filled'),
    sum: __('Sum'),
    average: __('Average'),
    min: __('Min'),
    max: __('Max'),
    earliest: __('Earliest'),
    latest: __('Latest'),
  }[key]
}

/** A calculation as a menu names it: Filled % apart from Filled. */
export function getCalculationMenuLabel(key) {
  return key === 'percent_filled'
    ? __('Filled (percent)')
    : getCalculationLabel(key)
}

/** A column header's right-click menu: Calculate, with the keys the fieldtype offers, and None once one is set. */
export function getHeaderMenu({ fieldtype, calculation, set }) {
  const keys = getCalculationKeys(fieldtype).map((key) => ({
    label: getCalculationMenuLabel(key),
    selected: key === calculation,
    onClick: () => set(key),
  }))
  const none = { label: __('None'), onClick: () => set(null) }
  const submenu = calculation ? [none, ...keys] : keys
  return [
    {
      group: '',
      hideLabel: true,
      options: [{ label: __('Calculate'), icon: 'lucide-sigma', submenu }],
    },
  ]
}

/** The calculations a column of this fieldtype offers, as the server accepts them. */
export function getCalculationKeys(fieldtype) {
  if (NUMBER_FIELDTYPES.includes(fieldtype)) {
    return [...COMMON_KEYS, ...NUMBER_KEYS]
  }
  if (DATE_FIELDTYPES.includes(fieldtype)) return [...COMMON_KEYS, ...DATE_KEYS]
  return COMMON_KEYS
}

/**
 * The field a column calculates over, or null when it cannot: synthetic
 * columns (`_assign`, tags), virtual fields, and fields above permission
 * level 0, since one unreadable field fails the whole request.
 */
export function getCalculationField(fieldname, meta) {
  const field = meta?.fields?.find((f) => f.fieldname === fieldname)
  if (!field) {
    const fieldtype = STANDARD_FIELDTYPES[fieldname]
    return fieldtype ? { fieldname, fieldtype } : null
  }
  if (field.is_virtual || Number(field.permlevel || 0) > 0) return null
  return field
}

/** The saved calculations the server can answer for the shown columns, as `{fieldname: key}`. */
export function getCalculationRequest(calculations, fieldnames, meta) {
  const request = {}
  for (const fieldname of fieldnames) {
    const key = calculations?.[fieldname]
    const field = key && getCalculationField(fieldname, meta)
    if (field && getCalculationKeys(field.fieldtype).includes(key)) {
      request[fieldname] = key
    }
  }
  return request
}

/** The saved calculations with one column's changed: `null` drops it. */
export function setCalculation(calculations, fieldname, key) {
  const next = { ...calculations }
  if (key) next[fieldname] = key
  else delete next[fieldname]
  return next
}

/**
 * A result as the footer shows it, in the field's own format: counts as
 * numbers, Filled % with a percent sign, sums and dates as the cells show
 * them. `formatters` are the cells' (`{Currency: (fieldname, record) => text}`).
 */
export function formatCalculation(key, value, field, formatters = {}) {
  if (value == null || value === '') return ''
  if (COUNT_KEYS.includes(key)) return Number(value).toLocaleString()
  if (key === 'percent_filled') return `${value}%`
  if (!VALUE_KEYS.includes(key)) return String(value)
  return formatValue(value, field, formatters)
}

function formatValue(value, field, formatters) {
  const { fieldtype, fieldname } = field
  if (fieldtype === 'Date') return formatDate(value, '', true)
  if (fieldtype === 'Datetime') return formatDate(value)
  if (fieldtype === 'Duration') return formatDuration(value)
  if (formatters[fieldtype]) {
    return formatters[fieldtype](fieldname, { [fieldname]: value })
  }
  return Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })
}
