// The generic list's selection helpers: `x` toggles the row under the pointer,
// else the keyboard row or the row with focus; Shift+X selects from the last
// toggled row up to it. The keys themselves are bindings on the shortcut
// engine (GenericListView).
import { ref } from 'vue'

// Enter keeps its own meaning on these
const CONTROL_SELECTOR = [
  'a[href]',
  'button',
  'input',
  'select',
  'textarea',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  ...[
    'button',
    'link',
    'checkbox',
    'radio',
    'switch',
    'tab',
    'menuitem',
    'option',
    'combobox',
  ].map((role) => `[role="${role}"]`),
].join(', ')

/**
 * Whether frappe's List has the keyboard row (J, K, ↵). An older frappe has
 * none: the keys pass through and the shortcuts list leaves them out. Set
 * when a list loads (GenericListView).
 */
export const keyboardRowSupported = ref(false)

// frappe/frappe#<keyboard-row PR>: the List's v-model:keyboard-row
export function hasKeyboardRow(List) {
  const props = List?.props ?? {}
  return Array.isArray(props)
    ? props.includes('keyboardRow')
    : 'keyboardRow' in props
}

/** Whether `target` is a control that takes Enter itself: a button, a link, a checkbox… */
export function isControlTarget(target) {
  return Boolean(target?.closest?.(CONTROL_SELECTOR))
}

// the record the keyboard row opened, by doctype: the way back puts the row there again
const openedByKeyboard = new Map()

export function rememberKeyboardOpen(doctype, name) {
  openedByKeyboard.set(doctype, String(name))
}

/** Whether the keyboard row opened `name` (and forget it): the list starts its keyboard row there. */
export function takeKeyboardOpen(doctype, name) {
  const isOpened = openedByKeyboard.get(doctype) === String(name)
  openedByKeyboard.delete(doctype)
  return isOpened
}

/** The name of the list row an element sits in, as its first cell marks it. */
export function rowNameAt(target) {
  const row = target?.closest?.('[data-slot="list-row"]')
  return row?.querySelector('[data-row-name]')?.dataset.rowName ?? null
}

/**
 * The row the keys act on: the one under the pointer; else the later of the
 * keyboard row and the row holding focus. Leaving a row hands it to the other.
 */
export function createRowCursor() {
  const rows = { hover: null, focus: null, keyboard: null }
  let latest = 'focus'

  function point(kind, name) {
    rows[kind] = name ?? null
    if (name && kind !== 'hover') latest = kind
  }

  return {
    get current() {
      const other = latest === 'focus' ? 'keyboard' : 'focus'
      return rows.hover ?? rows[latest] ?? rows[other]
    },
    hover: (name) => point('hover', name),
    focus: (name) => point('focus', name),
    keyboard: (name) => point('keyboard', name),
  }
}

/** The selection with `name` added, or taken out when it is in. */
export function toggleName(selection, name) {
  return selection.includes(name)
    ? selection.filter((selected) => selected !== name)
    : [...selection, name]
}

/** The selection plus every row from `anchor` to `to`; with no anchor, `to` alone. */
export function extendSelection(selection, names, anchor, to) {
  const start = anchor == null ? -1 : names.indexOf(anchor)
  const end = names.indexOf(to)
  const range =
    start < 0 || end < 0
      ? [to]
      : names.slice(Math.min(start, end), Math.max(start, end) + 1)
  return [...new Set([...selection, ...range])]
}

/**
 * The last toggled row after a selection change: the one row that changed, or
 * the old anchor when many did. An empty selection forgets it.
 */
export function getNextAnchor(before, after, anchor) {
  if (!after.length) return null
  const changed = [
    ...after.filter((name) => !before.includes(name)),
    ...before.filter((name) => !after.includes(name)),
  ]
  return changed.length === 1 ? changed[0] : anchor
}
