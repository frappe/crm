import { colors } from '@/utils'
import { getExtraFields } from '@/utils/genericListView'
import { hasEmail } from '@/utils/recordPage'
import { getStatusField } from '@/utils/recordStatus'
import { isPhoneField } from '@framework/ui/components/Fields'

// What a kanban card's "+" adds, in menu order; `tab` is the record page's
// tab the doctype's `activityTabs` must hold
const CARD_ACTIONS = [
  { key: 'note', tab: 'notes', label: 'New note', icon: 'lucide-notebook-pen' },
  { key: 'task', tab: 'tasks', label: 'New task', icon: 'lucide-square-check' },
  { key: 'call', tab: 'calls', label: 'Make a call', icon: 'lucide-phone' },
]

/**
 * The fields a kanban card reads besides its title and card fields: the
 * list's extra fields, the status for its dot and the phones for Call.
 */
export function getKanbanExtraFields(meta) {
  if (!meta) return []
  const phones = (meta.fields || []).filter(isPhoneField)
  return [
    ...new Set([
      ...getExtraFields(meta),
      getStatusField(meta)?.fieldname,
      ...phones.map((field) => field.fieldname),
    ]),
  ].filter(Boolean)
}

/** A card cell's CRM column for a field of `fields` (the doctype's meta fields). */
export function getCardColumn(fields = [], fieldname) {
  const field = fields.find((f) => f.fieldname === fieldname)
  if (!field) return { key: fieldname }
  return { key: fieldname, type: field.fieldtype, options: field.options }
}

/**
 * The column of a card's status dot: a Link status whose statuses have
 * colours, else null. None on a board split by the status: its column says it.
 */
export function getCardStatusColumn(meta, statusColors, columnField = null) {
  const field = getStatusField(meta)
  if (!field || !statusColors || field.fieldname === columnField) return null
  return getCardColumn(meta.fields, field.fieldname)
}

/**
 * The statuses' colours by name on a board split by a coloured Link status,
 * for its column dots; else null.
 */
export function getColumnStatusColors(meta, statusColors, columnField) {
  const isStatus = getStatusField(meta)?.fieldname === columnField
  return isStatus && statusColors ? statusColors : null
}

/**
 * A column's dot colour: the one the user picked, else its status's colour,
 * else one of CRM's colours in turn by the column's `index`. The old board
 * saved that turn's colour on a card move, so a saved colour equal to it is
 * read as not picked.
 */
export function getColumnDotColor(column, index, statusColors = null) {
  const turnColor = colors[index % colors.length]
  const status = statusColors?.[column.name]
  const isPicked = column.color && !(status && column.color === turnColor)
  return (isPicked && column.color) || status || turnColor
}

/**
 * The activity counts a card shows, in order: its kanban.js `counts`, else
 * emails for a doctype that takes email, and comments.
 */
export function getCardCountTabs(meta, counts = null) {
  return counts ?? [hasEmail(meta) && 'emails', 'comments'].filter(Boolean)
}

/**
 * Whether a card has a foot: none when its kanban.js names no counts and no
 * card actions, so it has nothing to show there.
 */
export function hasCardFoot({ counts = null, cardActions = null } = {}) {
  return !(counts?.length === 0 && cardActions?.length === 0)
}

/** A card's counts by tab, from the `_<activity>_count` fields get_kanban_view adds. */
export function getActivityCounts(record) {
  return {
    emails: record._email_count,
    notes: record._note_count,
    tasks: record._task_count,
    comments: record._comment_count,
  }
}

/**
 * The "+" menu's actions: the kanban page script's `cardActions` in its order,
 * else those whose tab an old kanban class's `activityTabs` holds; a note or
 * a task with `can.note` / `can.task`, a call with `can.call` (calling is on)
 * and a `phone` to call.
 */
export function getCardActions({
  cardActions = null,
  activityTabs = [],
  can = {},
  phone = '',
}) {
  const actions = cardActions
    ? cardActions
        .map((key) => CARD_ACTIONS.find((action) => action.key === key))
        .filter(Boolean)
    : CARD_ACTIONS.filter((action) => activityTabs.includes(action.tab))
  return actions.filter((action) =>
    action.key === 'call' ? Boolean(can.call && phone) : !!can[action.key],
  )
}

/** The record's first phone number, in the order of the doctype's fields. */
export function getRecordPhone(record, meta) {
  const field = (meta?.fields || []).find(
    (field) => isPhoneField(field) && record[field.fieldname],
  )
  return field ? String(record[field.fieldname]) : ''
}
