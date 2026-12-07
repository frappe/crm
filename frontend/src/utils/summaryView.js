// The summary view's setup, as get_summary_view answers it in `view` and CRM View
// Settings keeps it in group_by_settings:
// { group_by: [{ fieldname, date_unit }], values: [{ function, fieldname }], order }.

import { formatCurrency, formatNumber } from '@/utils/numberFormat'
import {
  getFilterQuery,
  LIST_FILTERS_QUERY,
  LIST_FILTERS_TITLE_QUERY,
} from '@/utils/genericListView'

export const MAX_VALUES = 4
export const VALUE_FUNCTIONS = [
  { value: 'sum', label: 'Sum' },
  { value: 'avg', label: 'Average' },
  { value: 'min', label: 'Min' },
  { value: 'max', label: 'Max' },
]
export const DATE_UNITS = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'quarter', label: 'Quarter' },
  { value: 'year', label: 'Year' },
]
export const DEFAULT_DATE_UNIT = 'month'

const VALUE_LABELS = {
  sum: 'Sum of {0}',
  avg: 'Average of {0}',
  min: 'Min of {0}',
  max: 'Max of {0}',
}
const VALUE_FIELDTYPES = ['Int', 'Float', 'Currency', 'Percent']
const GROUP_FIELDTYPES = ['Select', 'Link', 'Check', 'Date', 'Datetime']
const DATE_FIELDTYPES = ['Date', 'Datetime']
// a record's series groups nothing anyone asks about
const SKIPPED_GROUP_FIELDS = ['naming_series']
// fields every doctype has, which the server groups by too
const STANDARD_GROUP_FIELDS = [
  {
    fieldname: 'owner',
    label: 'Created By',
    fieldtype: 'Link',
    options: 'User',
  },
  { fieldname: 'creation', label: 'Created On', fieldtype: 'Datetime' },
]

/** The number fields a value can add up. */
export function getValueFields(fields = []) {
  return fields.filter(
    (field) =>
      VALUE_FIELDTYPES.includes(field.fieldtype) &&
      field.fieldname &&
      !field.hidden,
  )
}

/** The fields a summary can group by: dates last, then the standard ones it lacks. */
export function getGroupFields(fields = []) {
  const own = fields.filter(
    (field) =>
      GROUP_FIELDTYPES.includes(field.fieldtype) &&
      field.fieldname &&
      !SKIPPED_GROUP_FIELDS.includes(field.fieldname) &&
      !field.hidden,
  )
  const names = new Set(own.map((field) => field.fieldname))
  const standard = STANDARD_GROUP_FIELDS.filter((f) => !names.has(f.fieldname))
  const all = [...own, ...standard]
  return [
    ...all.filter((field) => !isDateField(field)),
    ...all.filter(isDateField),
  ]
}

export function isDateField(field) {
  return DATE_FIELDTYPES.includes(field?.fieldtype)
}

/** The field a fieldname names, the standard ones included. */
export function getGroupField(fields, fieldname) {
  return getGroupFields(fields).find((field) => field.fieldname === fieldname)
}

/** get_summary_view's setup arguments; none until the server has picked its defaults. */
export function getSummaryParams(setup) {
  if (!setup) return {}
  const [group = {}] = setup.group_by || []
  return {
    group_by: group.fieldname || null,
    date_unit: group.date_unit || null,
    values: setup.values || [],
    order: setup.order || '',
  }
}

/** The setup with one more value; at most MAX_VALUES, and never one it shows already. */
export function withValue(setup, value) {
  const values = setup.values || []
  const isShown = values.some((one) => isSameValue(one, value))
  if (isShown || values.length >= MAX_VALUES) return setup
  return { ...setup, values: [...values, pickValue(value)] }
}

/** The setup with its value at `index` changed; the order stays on that column. */
export function withChangedValue(setup, index, value) {
  const values = [...(setup.values || [])]
  if (values.some((one, i) => i !== index && isSameValue(one, value))) {
    return setup
  }
  values[index] = pickValue(value)
  return { ...setup, values }
}

/** The setup without its value at `index`; an order on a later value follows it. */
export function withoutValue(setup, index) {
  const values = (setup.values || []).filter((_, i) => i !== index)
  const [column, direction] = parseOrder(setup.order)
  let order = setup.order || null
  const valueIndex = getValueIndex(column)
  if (valueIndex === index) order = null
  if (valueIndex > index) order = `value_${valueIndex - 1} ${direction}`
  return { ...setup, values, order }
}

/** The setup grouped by another field, in that field's own order; a new unit keeps the order. */
export function withGroupBy(setup, fieldname, dateUnit = null) {
  const isSameField = setup.group_by?.[0]?.fieldname === fieldname
  return {
    ...setup,
    group_by: [{ fieldname, date_unit: dateUnit }],
    order: isSameField ? setup.order : null,
  }
}

/** The setup with a column's width, or without it (back to auto) when `width` is empty. */
export function withColumnWidth(setup, key, width) {
  const widths = { ...setup.widths }
  if (width) widths[key] = width
  else delete widths[key]
  return { ...setup, widths }
}

/** A value column's width key: the value itself, so a width stays with it when others move. */
export function getValueWidthKey(value) {
  return `${value.function}:${value.fieldname}`
}

/**
 * The order after a click on a column's header: the other direction on the
 * sorted column, else labels A to Z and numbers largest first.
 */
export function getNextOrder(order, column) {
  const [current, direction] = parseOrder(order)
  if (current === column) {
    return `${column} ${direction === 'asc' ? 'desc' : 'asc'}`
  }
  return `${column} ${column === 'label' ? 'asc' : 'desc'}`
}

/** The column and direction of an order such as "count desc"; [] for the field's own order. */
export function parseOrder(order) {
  return order ? order.split(' ') : []
}

/** What the sort control says: "Stage order", "Most deals first", "Z to A" … */
export function getOrderLabel(order, { groupField, values = [], plural }) {
  const [column, direction] = parseOrder(order)
  const isDate = isDateField(groupField)
  if (!column) return getOwnOrderLabel(groupField, plural)
  const isAsc = direction === 'asc'
  if (column === 'label') {
    if (isDate) return isAsc ? __('Oldest first') : __('Newest first')
    return isAsc ? __('A to Z') : __('Z to A')
  }
  if (column === 'count') {
    return isAsc
      ? __('Fewest {0} first', [plural])
      : __('Most {0} first', [plural])
  }
  const label = values[getValueIndex(column)]?.label || ''
  return isAsc
    ? __('Lowest {0} first', [label])
    : __('Highest {0} first', [label])
}

/** Every order the sort control offers, the field's own first; `values` as get_summary_view describes them. */
export function getOrderOptions(order, context) {
  const orders = [
    null,
    'count desc',
    'count asc',
    'label asc',
    'label desc',
    ...(context.values || []).flatMap((_, index) => [
      `value_${index} desc`,
      `value_${index} asc`,
    ]),
  ]
  const current = order || null
  // a field with no own order sorts most first; one row says it
  const isOwnMostFirst =
    getOrderLabel(null, context) === getOrderLabel('count desc', context)
  const twin = current === 'count desc' ? null : 'count desc'
  return orders
    .filter((value) => !isOwnMostFirst || value !== twin)
    .map((value) => ({
      value,
      label: getOrderLabel(value, context),
      selected: current === value,
    }))
}

function getOwnOrderLabel(groupField, plural) {
  if (isDateField(groupField)) return __('Date order')
  const hasOwnOrder =
    groupField?.fieldtype === 'Select' ||
    (groupField?.fieldtype === 'Link' && groupField.fieldname === 'status')
  if (hasOwnOrder) return __('{0} order', [__(groupField.label)])
  return __('Most {0} first', [plural])
}

/** "Sum of Deal value", from the doctype's fields. */
export function getValueLabel(value, fields = []) {
  const field = fields.find((f) => f.fieldname === value.fieldname)
  return __(VALUE_LABELS[value.function], [__(field?.label || value.fieldname)])
}

/** A value column's header: a sum by its field's name, in the base currency when converted. */
export function getValueHeader(value, fields = []) {
  const field = fields.find((f) => f.fieldname === value.fieldname)
  const label =
    value.function === 'sum'
      ? __(field?.label || value.fieldname)
      : getValueLabel(value, fields)
  return value.is_converted && value.currency
    ? `${label} (${value.currency})`
    : label
}

/** The group field's name in the bar and the table: "Close date (month)" for a date. */
export function getGroupLabel(field, dateUnit) {
  if (!field) return ''
  const label = __(field.label)
  if (!isDateField(field) || !dateUnit) return label
  return `${label} (${__(dateUnit)})`
}

/** The setup in one line, as the phone shows it: "Count and Sum of Deal value by Stage". */
export function getSentence(setup, fields = []) {
  if (!setup) return ''
  const values = [
    __('Count'),
    ...(setup.values || []).map((value) => getValueLabel(value, fields)),
  ]
  const shown =
    values.length === 2 ? __('{0} and {1}', values) : values.join(', ')
  const [group = {}] = setup.group_by || []
  const field = getGroupField(fields, group.fieldname)
  return __('{0} by {1}', [shown, getGroupLabel(field, group.date_unit)])
}

/**
 * A value as the table shows it. A converted Currency names the base
 * currency; a raw one adds up mixed currencies, so it shows no symbol.
 */
export function formatSummaryValue(number, value = {}) {
  if (number == null) return '—'
  if (value.fieldtype === 'Currency') {
    if (value.is_converted && value.currency) {
      return formatCurrency(number, '', value.currency, 0)
    }
    return formatNumber(number, '', 0)
  }
  if (value.fieldtype === 'Percent') return `${formatNumber(number, '', 1)}%`
  if (value.fieldtype === 'Int' && value.function !== 'avg') {
    return formatNumber(number, '', 0)
  }
  return formatNumber(number, '', 2)
}

/** A group's share of the total, as "27.1%"; empty when the total is 0. */
export function getShare(number, total) {
  if (!total) return ''
  if (number === total) return '100%'
  return `${((100 * (number || 0)) / total).toFixed(1)}%`
}

/** A bar's width in percent of the largest value. */
export function getBarWidth(number, largest) {
  if (!largest || !number || number < 0) return 0
  return Math.min(100, (100 * number) / largest)
}

/** The list's filters with a group's own: the summary's filters, then the group field's. */
export function getGroupFilters(filters, groupField, group) {
  return { ...filters, [groupField.fieldname]: group.filter }
}

/**
 * The URL query that opens a group's records in the doctype's list. The
 * generic list reads one key per field and shows each as a filter; a
 * built-in list page reads them all from one `filters` key and shows one
 * chip, named by `title`.
 */
export function getGroupQuery(filters, isGenericListPage, title = '') {
  if (isGenericListPage) return getFilterQuery(filters)
  return {
    [LIST_FILTERS_QUERY]: JSON.stringify(filters),
    [LIST_FILTERS_TITLE_QUERY]: title,
  }
}

/** The built-in list's chip for a group: "Status: Won", and how many of the summary's filters came along. */
export function getGroupChipTitle(groupLabel, label, otherFilters = 0) {
  const title = `${groupLabel}: ${label}`
  if (!otherFilters) return title
  return otherFilters === 1
    ? __('{0} and 1 more filter', [title])
    : __('{0} and {1} more filters', [title, otherFilters])
}

function isSameValue(a, b) {
  return a.function === b.function && a.fieldname === b.fieldname
}

function pickValue(value) {
  return { function: value.function, fieldname: value.fieldname }
}

function getValueIndex(column) {
  const match = /^value_(\d+)$/.exec(column || '')
  return match ? Number(match[1]) : -1
}
