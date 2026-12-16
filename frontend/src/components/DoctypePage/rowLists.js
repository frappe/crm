// The DocType tables Design mode edits as one-line rows on the Settings tab:
// Connections (links), Buttons on a record (actions) and Status colors
// (states), as get_doctype_page's `lists` holds them. Each list names its
// columns (the dialog's fields, in order), what a row reads in its two lanes,
// and a new row. The page's settings draft holds a whole list as one value.

/** DocType State's colors, as Frappe offers them. */
export const STATE_COLORS = [
  'Blue',
  'Cyan',
  'Gray',
  'Green',
  'Light Blue',
  'Orange',
  'Pink',
  'Purple',
  'Red',
  'Yellow',
]
const ACTION_TYPES = ['Server Action', 'Route']

// a column: `key` (the DocType table's field), `label`, `show` (text, doctype, select or check), and `required`
const column = (key, label, show = 'text', extra = {}) => ({
  key,
  label,
  show,
  ...extra,
})

export const ROW_LISTS = {
  links: {
    noun: 'connection',
    columns: [
      column('link_doctype', 'Doctype', 'doctype', { required: true }),
      column('link_fieldname', 'Field that links back', 'text', {
        required: true,
        placeholder: 'reference_name',
      }),
      column('group', 'Group', 'text', { placeholder: 'None' }),
      column('hidden', 'Hidden', 'check'),
    ],
    title: (row) => __(row.link_doctype),
    detail: (row) => withGroup(row, row.link_fieldname),
  },
  actions: {
    noun: 'button',
    columns: [
      column('label', 'Label', 'text', { required: true }),
      column('action_type', 'Runs', 'select', {
        required: true,
        options: ACTION_TYPES,
      }),
      column('action', 'Method or route', 'text', {
        required: true,
        placeholder: 'app.module.method or /app/route',
      }),
      column('group', 'Group', 'text', { placeholder: 'None' }),
      column('hidden', 'Hidden', 'check'),
    ],
    title: (row) => __(row.label),
    detail: (row) => withGroup(row, `${__(row.action_type)} · ${row.action}`),
  },
  states: {
    noun: 'status color',
    columns: [
      column('title', 'Status', 'text', { required: true }),
      column('color', 'Color', 'select', {
        required: true,
        options: STATE_COLORS,
      }),
    ],
    title: (row) => __(row.title),
    detail: (row) => __(row.color),
  },
}

// what a row reads at the right: its value, its group, and Hidden when it is
function withGroup(row, text) {
  return [text, row.group, row.hidden && __('Hidden')]
    .filter(Boolean)
    .join(' · ')
}

/** A new row of `list`: every column empty, the first choice of a select. */
export function getNewRow(list) {
  return Object.fromEntries(
    ROW_LISTS[list].columns.map((each) => [
      each.key,
      each.show === 'check' ? 0 : each.options?.[0] || '',
    ]),
  )
}

/** The first required column `row` leaves empty, or null. */
export function getMissingColumn(list, row) {
  return (
    ROW_LISTS[list].columns.find(
      (each) => each.required && !String(row[each.key] ?? '').trim(),
    ) || null
  )
}

/** `rows` with `row` put in at `index` (null adds it at the end). */
export function withRow(rows, row, index = null) {
  const next = [...(rows || [])]
  if (index === null) next.push(row)
  else next.splice(index, 1, row)
  return next
}

/** `rows` without the row at `index`. */
export function withoutRow(rows, index) {
  return (rows || []).filter((_, each) => each !== index)
}

/** `rows` with the row at `index` shown or hidden. */
export function withHidden(rows, index, hidden) {
  return withRow(rows, { ...rows[index], hidden: hidden ? 1 : 0 }, index)
}
