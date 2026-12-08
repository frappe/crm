// The Breakdown dialog's pure parts: its ⋯ menu item, its title, its phone summary
// and column widths, and the list filters a clicked group row turns into.
import { columnId } from '@framework/ui/components/GroupBy'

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
