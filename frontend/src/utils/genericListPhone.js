import { getCell, getTitleKey } from '@/utils/genericList'
import {
  formatCell,
  getCellProperty,
  getColumnOverride,
  getRowActionOptions,
} from '@/utils/pageExtensions'
import { getSlaClock, getSlaTimeText } from '@/utils/slaClock'
import { spriteIcon } from '@/utils/spriteIcon'
import { dayjsLocal } from 'frappe-ui'

const TIMESTAMP_KEYS = ['modified', 'creation']
const STATUS_KEYS = ['status', 'workflow_state', 'docstatus']
// values a one-line summary cannot show
const NOT_IN_LINE_TYPES = ['Check', 'Rating', 'Text Editor', 'HTML Editor']
const STATUS_THEMES = {
  green: ['completed', 'closed', 'converted', 'won', 'active', 'paid'],
  red: ['cancelled', 'lost', 'rejected', 'overdue', 'blocked', 'expired'],
  orange: ['pending', 'pending review', 'on hold', 'hold', 'replied'],
  blue: ['open', 'working', 'in progress', 'interested', 'opportunity'],
}

/**
 * How a phone row reads a view's columns: the title, two columns on one line,
 * then status and time on the right. The title is getTitleKey's field, so a
 * Name column never repeats it. `spare` is the next column, for a row whose
 * `rowTitle` reads as one of the line's (getPhoneLine).
 */
export function getPhoneRowParts(columns = [], meta = null) {
  const titleKey = getTitleKey(meta)
  const status =
    STATUS_KEYS.map((key) => columns.find((c) => c.key === key)).find(
      Boolean,
    ) || (meta?.is_submittable ? { key: 'docstatus', type: 'Docstatus' } : null)
  const time = columns.find((c) => TIMESTAMP_KEYS.includes(c.key)) || null
  const shown = [titleKey, 'name', status?.key, time?.key, '_liked_by']
  const [first, second, spare = null] = columns.filter(
    (c) => !shown.includes(c.key) && !NOT_IN_LINE_TYPES.includes(c.type),
  )
  const line = [first, second].filter(Boolean)
  return { titleKey, status, time, line, spare }
}

/**
 * A list script's `format` of a record's cell, or undefined when no script
 * formats that column. A column `component` falls back to the plain value: a
 * phone row is one line of text.
 */
export function getFormattedText(scriptColumns = [], fieldname, record) {
  const column = getColumnOverride(scriptColumns, fieldname)
  return column?.format ? formatCell(column, record) : undefined
}

/**
 * The row's title: the list script's `rowTitle(row)`, else its title field
 * (as the script formats that column), else its name.
 */
export function getPhoneTitle(record, parts, scriptColumns = [], rowTitle) {
  const title = rowTitle?.(record)
  if (title != null && title !== '') return String(title)
  const text = getFormattedText(scriptColumns, parts.titleKey, record)
  return text ?? (record[parts.titleKey] || record.name)
}

/**
 * The line under the title: the columns' shown values, joined. A value that
 * reads as the row's `title` gives its place to the `spare` column, so the
 * line never repeats the title.
 */
export function getPhoneLine(
  record,
  columns,
  options = {},
  scriptColumns = [],
  { title = null, spare = null } = {},
) {
  const getLabel = (column) =>
    getFormattedText(scriptColumns, column.key, record) ??
    getLineLabel(column, record, options)
  let labels = columns.map(getLabel)
  if (title != null && labels.includes(title)) {
    labels = labels.filter((label) => label !== title)
    if (spare) labels.push(getLabel(spare))
  }
  return labels.filter((label) => label !== '' && label != null).join(' · ')
}

/**
 * The status badge's label and theme (the list script's `badge`, else the
 * cell's; and `color`, a coloured Link status's, or `icon`, the list
 * script's), or null for a record with no status.
 */
export function getPhoneStatus(
  record,
  column,
  options = {},
  scriptColumns = [],
) {
  if (!column) return null
  const cell = getCell(column, record, options)
  const label =
    getFormattedText(scriptColumns, column.key, record) ?? cell.label
  if (!label) return null
  // a coloured Link status keeps its colour, as the record page's status
  if (cell.kind === 'statusDot') {
    return { label: String(label), theme: 'gray', color: cell.color }
  }
  const script = getColumnOverride(scriptColumns, column.key)
  const icon = script && getCellProperty(script, 'icon', record)
  // the script's badge colour, as the list draws it
  const badge = script && getCellProperty(script, 'badge', record)
  return {
    label: String(label),
    theme: badge || cell.theme || getStatusTheme(cell.label),
    ...(icon && { icon }),
  }
}

// an SLA status reads as the list cell's words, as of now
function getLineLabel(column, record, options) {
  const cell = getCell(column, record, options)
  if (cell.kind !== 'sla') return cell.label
  const parse = (value) => dayjsLocal(value).toDate()
  const clock = getSlaClock(record, new Date(), parse)
  return clock ? getSlaTimeText(clock) : cell.label
}

/** A row's script actions as sheet options; an action whose condition throws is hidden. */
export function getPhoneRowActions(rowActions = [], row) {
  return getRowActionOptions(rowActions, row).map((option) => ({
    ...option,
    icon: spriteIcon(option.icon),
  }))
}

/** A Select status's badge color from common words; others stay gray. */
export function getStatusTheme(label = '') {
  const word = String(label).toLowerCase()
  const theme = Object.keys(STATUS_THEMES).find((key) =>
    STATUS_THEMES[key].includes(word),
  )
  return theme || 'gray'
}

/** The kanban stage a card moves to, with the stages' records moved too. */
export function moveKanbanCard(stages, name, to) {
  const from = stages.find((stage) =>
    stage.data.some((record) => record.name === name),
  )
  const target = stages.find((stage) => stage.column.name === to)
  if (!from || !target || from === target) return false
  const record = from.data.find((r) => r.name === name)
  from.data = from.data.filter((r) => r.name !== name)
  target.data = [record, ...target.data]
  shiftCount(from.column, -1)
  shiftCount(target.column, 1)
  return true
}

function shiftCount(column, by) {
  column.count = (column.count || 0) + by
  column.all_count = (column.all_count || 0) + by
}
