// The generic list's selection keys: `x` toggles the row under the pointer or
// with focus, Shift+X selects from the last toggled row up to it, `.` opens
// the bulk bar's More and Esc clears the selection.
import { SHORTCUTS, matchesShortcut } from '@/utils/shortcuts'

// a checkbox takes no text: Esc after the select-all box still clears
const TYPING_SELECTOR = [
  'input:not([type="checkbox"]):not([type="radio"])',
  'textarea',
  'select',
  '[contenteditable]:not([contenteditable="false"])',
].join(', ')
const OVERLAY_SELECTOR = '[role="dialog"], [role="alertdialog"], [role="menu"]'

/**
 * What a keydown asks of the list: 'toggle', 'extend', 'menu', 'clear' or
 * null. Nothing while typing, with Ctrl, Alt or Meta, or under an overlay.
 */
export function getListKeyAction(event, state) {
  if (event.ctrlKey || event.metaKey || event.altKey) return null
  if (isTypingTarget(event.target) || state.overlayOpen) return null
  const action = actionOf(event)
  const needsCursor = action === 'toggle' || action === 'extend'
  if (needsCursor ? !state.hasCursor : !state.hasSelection) return null
  return action
}

/** Whether a dialog or a menu is open, whose keys come first. */
export function isOverlayOpen(root = document) {
  return Boolean(root.querySelector(OVERLAY_SELECTOR))
}

export function isTypingTarget(target) {
  return Boolean(target?.closest?.(TYPING_SELECTOR))
}

/** The name of the list row an element sits in, as its first cell marks it. */
export function rowNameAt(target) {
  const row = target?.closest?.('[data-slot="list-row"]')
  return row?.querySelector('[data-row-name]')?.dataset.rowName ?? null
}

/**
 * The row the keys act on: the one under the pointer or holding focus, the
 * later of the two. Leaving a row hands it to the other one.
 */
export function createRowCursor() {
  const rows = { hover: null, focus: null }
  let current = null

  function point(kind, name) {
    const previous = rows[kind]
    if (previous === name) return
    rows[kind] = name
    const other = rows[kind === 'hover' ? 'focus' : 'hover']
    if (name) current = name
    else if (current === previous) current = other
  }

  return {
    get current() {
      return current
    },
    hover: (name) => point('hover', name),
    focus: (name) => point('focus', name),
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

function actionOf(event) {
  if (matchesShortcut(event, SHORTCUTS.selectRow)) return 'toggle'
  if (matchesShortcut(event, SHORTCUTS.selectRange)) return 'extend'
  if (matchesShortcut(event, SHORTCUTS.bulkMenu)) return 'menu'
  if (event.key === 'Escape') return 'clear'
  return null
}
