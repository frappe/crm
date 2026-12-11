// A shortcut is `{ key, mod, shift, alt }`: `key` as KeyboardEvent.key gives it
// ('k', 'Enter', '.'), `mod` is ⌘ on a Mac and Ctrl elsewhere (either works on
// both). `shift: 'any'` is for a symbol some keyboards type with Shift ('?'). Declared once here, read by the handler and by the palette row.

/** The shortcuts a handler and a palette row share. */
export const SHORTCUTS = {
  openSearch: { key: 'k', mod: true },
  save: { key: 's', mod: true },
  findInList: { key: 'Enter', shift: true },
  newEvent: { key: 'e', mod: true },
  duplicateEvent: { key: 'd', mod: true },
  selectRow: { key: 'x' },
  selectRange: { key: 'x', shift: true },
  bulkMenu: { key: '.' },
  showShortcuts: { key: '?', shift: 'any' },
}

const MODIFIER_LABELS = {
  mac: { mod: '⌘', shift: '⇧', alt: '⌥' },
  other: { mod: 'Ctrl', shift: 'Shift', alt: 'Alt' },
}

const KEY_LABELS = {
  Enter: '↵',
  Escape: 'esc',
  Backspace: '⌫',
  Delete: 'Del',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
}

/** Whether the browser runs on a Mac, an iPhone or an iPad: ⌘ in place of Ctrl. */
export function isMacPlatform(browser = globalThis.navigator) {
  const platform = browser?.userAgentData?.platform || browser?.platform || ''
  return /Mac|iPhone|iPad|iPod/i.test(platform)
}

/** The modifier label of the platform: ⌘ on a Mac, else Ctrl. */
export function getModKey(mac = isMacPlatform()) {
  return MODIFIER_LABELS[mac ? 'mac' : 'other'].mod
}

/** A shortcut's key chips, modifiers first: `['⌘', 'K']` on a Mac, `['Ctrl', 'K']` elsewhere. */
export function getShortcutKeys(shortcut, mac = isMacPlatform()) {
  const labels = MODIFIER_LABELS[mac ? 'mac' : 'other']
  const modifiers = ['mod', 'shift', 'alt'].filter(
    (name) => shortcut[name] === true,
  )
  return [...modifiers.map((name) => labels[name]), keyLabel(shortcut.key)]
}

/** Whether `event` is `shortcut`: its key, and exactly its modifiers (⌘ or Ctrl for `mod`). */
export function matchesShortcut(event, shortcut) {
  if (!event?.key || !shortcut?.key) return false
  return (
    event.key.toLowerCase() === shortcut.key.toLowerCase() &&
    Boolean(event.metaKey || event.ctrlKey) === Boolean(shortcut.mod) &&
    (shortcut.shift === 'any' ||
      Boolean(event.shiftKey) === Boolean(shortcut.shift)) &&
    Boolean(event.altKey) === Boolean(shortcut.alt)
  )
}

/** Whether two shortcuts are the same keys. */
export function isSameShortcut(one, other) {
  return matchesShortcut(
    {
      key: one.key,
      metaKey: one.mod,
      shiftKey: one.shift,
      altKey: one.alt,
    },
    other,
  )
}

function keyLabel(key) {
  if (KEY_LABELS[key]) return KEY_LABELS[key]
  return key.length === 1 ? key.toUpperCase() : key
}
