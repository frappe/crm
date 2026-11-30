import { getCell } from '@/utils/genericList'
import {
  formatCell,
  getColumnOverride,
  getRowActionOptions,
} from '@/utils/pageExtensions'
import { spriteIcon } from '@/utils/spriteIcon'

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
 * then status and time on the right. The title is the meta's title field (or
 * the name), so a Name column never repeats it.
 */
export function getPhoneRowParts(columns = [], meta = null) {
  const titleKey = meta?.title_field || 'name'
  const status =
    STATUS_KEYS.map((key) => columns.find((c) => c.key === key)).find(
      Boolean,
    ) || (meta?.is_submittable ? { key: 'docstatus', type: 'Docstatus' } : null)
  const time = columns.find((c) => TIMESTAMP_KEYS.includes(c.key)) || null
  const shown = [titleKey, 'name', status?.key, time?.key, '_liked_by']
  const line = columns
    .filter(
      (c) => !shown.includes(c.key) && !NOT_IN_LINE_TYPES.includes(c.type),
    )
    .slice(0, 2)
  return { titleKey, status, time, line }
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

/** The row's title: its title field, else its name. */
export function getPhoneTitle(record, parts, scriptColumns = []) {
  const text = getFormattedText(scriptColumns, parts.titleKey, record)
  return text ?? (record[parts.titleKey] || record.name)
}

/** The line under the title: the two columns' shown values, joined. */
export function getPhoneLine(
  record,
  columns,
  options = {},
  scriptColumns = [],
) {
  return columns
    .map(
      (column) =>
        getFormattedText(scriptColumns, column.key, record) ??
        getCell(column, record, options).label,
    )
    .filter((label) => label !== '' && label != null)
    .join(' · ')
}

/** The status badge's label and theme, or null for a record with no status. */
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
  return {
    label: String(label),
    theme: cell.theme || getStatusTheme(cell.label),
  }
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

/**
 * Header actions (as CustomActions takes them) as option groups for a
 * DropdownSheet: plain actions first, unheaded; then each menu under its
 * button label, group or label. Menus with one heading share a group.
 */
export function getActionGroups(actions = []) {
  const plain = actions.filter((action) => !isMenu(action))
  const groups = plain.length
    ? [{ group: __('Actions'), hideLabel: true, options: plain.map(toOption) }]
    : []
  for (const action of actions.filter(isMenu)) {
    const heading = getMenuHeading(action)
    const options = (action.options || action.items || []).map(toOption)
    const group = groups.find((g) => !g.hideLabel && g.group === heading)
    if (group) group.options.push(...options)
    else groups.push({ group: heading, options })
  }
  return groups
}

function isMenu(action) {
  return Boolean(action.group || action.items)
}

// desktop shows a menu as a button with its buttonLabel, or in the ⋯ menu under its group
function getMenuHeading(action) {
  if (action.buttonLabel) return action.buttonLabel
  return typeof action.group === 'string' ? action.group : action.label
}

// a script's icon is known only at runtime: it renders from the sprite
function toOption(action) {
  return {
    label: action.label,
    icon: spriteIcon(action.icon),
    onClick: () => action.onClick?.(() => {}),
  }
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
