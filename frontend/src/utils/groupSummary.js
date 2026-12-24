// The Breakdown dialog's pure parts: its ⋯ menu item, its title, its Show menu, its
// phone summary and column widths, the list filters a clicked group row turns into,
// and its export link.
import { columnId, serializeGroupBy } from '@framework/ui/components/GroupBy'

/** The ⋯ menu item that opens the Breakdown dialog, the same on every list menu. */
export function getBreakdownOption(onClick) {
  return { label: __('Breakdown'), icon: 'lucide-chart-bar', onClick }
}

/** "Deals by Status", "Leads by Status, Source"; "Breakdown" before a field is picked. */
export function getGroupSummaryTitle(doctypeLabel, fieldLabels = []) {
  if (!fieldLabels.length) return __('Breakdown')
  return __('{0} by {1}', [doctypeLabel, fieldLabels.join(', ')])
}

/** Phone: "Status · Count, Sum of Deal Value", the one line that stands for the setup. */
export function getGroupSummaryText(fieldLabels, valueLabels) {
  return [fieldLabels.join(', '), valueLabels.join(', ')]
    .filter(Boolean)
    .join(' · ')
}

/**
 * The Show picker's menu: "Count", then Sum, Average, Min and Max, each opening the
 * fields it applies to; a function with no field left is left out. `functions` are
 * `{ value, label, fields }`, `taken` the keys other rows hold, and `onPick` gets a
 * key: "count" or "sum:deal_value". The `current` key is marked selected.
 */
export function getAggregateMenu(
  functions,
  { current = '', taken = [], onPick },
) {
  const isFree = (key) => key === current || !taken.includes(key)
  const item = (label, key) => ({
    label,
    selected: key === current,
    onClick: () => onPick(key),
  })
  return functions.flatMap((fn) => {
    if (fn.value === 'count') {
      return isFree('count') ? [item(__('Count'), 'count')] : []
    }
    const submenu = (fn.fields || [])
      .filter((f) => isFree(`${fn.value}:${f.fieldname}`))
      .map((f) => item(__(f.label), `${fn.value}:${f.fieldname}`))
      .sort((a, b) => a.label.localeCompare(b.label))
    return submenu.length ? [{ label: __(fn.label), submenu }] : []
  })
}

/** "Count" or "Sum of Lead Score" for an aggregate key, from the same `functions`. */
export function getAggregateLabel(functions, key) {
  const [value, fieldname] = key.split(':')
  const fn = functions.find((f) => f.value === value)
  if (!fn || value === 'count') return __(fn?.label || value)
  const field = fn.fields?.find((f) => f.fieldname === fieldname)
  return __('{0} of {1}', [__(fn.label), __(field?.label || fieldname)])
}

// rem: a count fits "Count" and its sort glyph; other values fit an amount
const PHONE_COUNT_WIDTH = 4
const PHONE_VALUE_WIDTH = 8
// rem: the table's row padding (0.5rem a side), and a 0.5rem gap before each track
// but the first (the table adds a fill track after the columns)
const PHONE_ROW_PADDING = 1
const PHONE_COLUMN_GAP = 0.5

/**
 * Phone: column tracks that keep every value on screen at a phone's width. Values
 * take a fixed width; grouped fields share the rest of the table's container
 * (100cqw), down to 5rem each. Never saved on the view.
 */
export function getPhoneColumnWidths({ fields, aggregates }) {
  const widths = {}
  let taken =
    PHONE_ROW_PADDING + (fields.length + aggregates.length) * PHONE_COLUMN_GAP
  for (const aggregate of aggregates) {
    const width =
      aggregate.function === 'count' ? PHONE_COUNT_WIDTH : PHONE_VALUE_WIDTH
    widths[columnId(aggregate)] = `${width}rem`
    taken += width
  }
  for (const fieldname of fields) {
    widths[columnId(fieldname)] =
      `max(5rem, calc((100cqw - ${taken}rem) / ${fields.length}))`
  }
  return widths
}

// columns that hold a JSON list (assignees, tags), matched by a LIKE as the list does
const LIST_COLUMNS = ['_assign', '_user_tags']

/** The list filters that narrow the list to one group row: each grouped field's value. */
export function getGroupFilters(fields, row) {
  return Object.fromEntries(
    fields.map((fieldname) => [
      fieldname,
      getGroupFilter(fieldname, row[fieldname]),
    ]),
  )
}

function getGroupFilter(fieldname, value) {
  if (value === null || value === undefined || value === '') {
    return ['is', 'not set']
  }
  if (LIST_COLUMNS.includes(fieldname)) return ['like', `%${value}%`]
  return value
}

/**
 * Whether Export can download the groups as the table shows them. Groups by assignee
 * come from their own API, and a report export would group the raw assignee lists.
 */
export function canExportGroups(settings) {
  const fields = settings?.fields || []
  return Boolean(fields.length) && !fields.includes('_assign')
}

/**
 * The report export's arguments for the Breakdown table: one row per group, every
 * group, with the shown values and sort, under the given filters (@me already
 * resolved), and its Total row when shown (left out with an Average, which the
 * export cannot total). `fileType` is "Excel" or "CSV"; the file takes the title.
 */
export function getGroupSummaryExportParams({
  doctype,
  title,
  settings,
  filters,
  fileType,
}) {
  const grouped = serializeGroupBy(settings)
  const params = {
    file_format_type: fileType,
    title: title || doctype,
    doctype,
    fields: JSON.stringify(grouped.fields),
    filters: JSON.stringify(filters),
    group_by: grouped.group_by,
    order_by: grouped.order_by,
    view: 'Report',
  }
  if (hasExportTotals(settings)) params.add_totals_row = 1
  return params
}

// the export totals the group rows; an average of averages would be wrong
function hasExportTotals(settings) {
  return (
    Boolean(settings.showTotals) &&
    !settings.aggregates.some((aggregate) => aggregate.function === 'avg')
  )
}
