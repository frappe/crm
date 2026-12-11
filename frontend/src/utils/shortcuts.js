// A shortcut is `{ key, mod, shift, alt, scope }`: `key` as KeyboardEvent.key gives it
// ('k', 'Enter', '.'), `also` another key that does the same ('Delete' for
// 'Backspace'), `mod` is ⌘ on a Mac and Ctrl elsewhere (either works on
// both). `shift: 'any'` is for a symbol some keyboards type with Shift or AltGr
// ('.', '/', '['). `sequence` waits for a second key ('G' then a letter). `scope`
// is where the key works: anywhere, on a list or on a record. Declared once here,
// read by the handler, the palette row, the tooltip and the shortcuts list.

/** The shortcuts a handler and a palette row share. */
export const SHORTCUTS = {
  openSearch: { key: 'k', mod: true, scope: 'anywhere' },
  create: { key: 'c', scope: 'anywhere' },
  searchList: { key: '/', shift: 'any', scope: 'anywhere' },
  goTo: { key: 'g', sequence: true, scope: 'anywhere' },
  moreMenu: { key: '.', shift: 'any', scope: 'anywhere' },
  toggleSidebar: { key: '[', shift: 'any', scope: 'anywhere' },
  stepBack: { key: 'Escape', scope: 'anywhere' },
  save: { key: 's', mod: true, scope: 'record' },
  findInList: { key: 'Enter', shift: true },
  newEvent: { key: 'e', mod: true },
  duplicateEvent: { key: 'd', mod: true },
  selectRow: { key: 'x', scope: 'list' },
  selectRange: { key: 'x', shift: true, scope: 'list' },
  showShortcuts: { key: '?', shift: 'any', scope: 'anywhere' },
  filter: { key: 'f', scope: 'list' },
  switchView: { key: 'v', scope: 'list' },
  refresh: { key: 'r', scope: 'list' },
  selectAll: { key: 'a', mod: true, scope: 'list' },
  assignSelection: { key: 'a', scope: 'list' },
  deleteSelection: {
    key: 'Backspace',
    also: 'Delete',
    mod: true,
    scope: 'list',
  },
  // a digit 1 to 9 (getTabIndex); the key names the range for the list
  openTab: { key: '1…9', scope: 'record' },
  assign: { key: 'a', scope: 'record' },
  assignToMe: { key: 'i', scope: 'record' },
  status: { key: 's', scope: 'record' },
  email: { key: 'e', scope: 'record' },
  comment: { key: 'm', scope: 'record' },
  note: { key: 'n', scope: 'record' },
  task: { key: 't', scope: 'record' },
  logCall: { key: 'l', scope: 'record' },
  attach: { key: 'u', scope: 'record' },
  deleteRecord: {
    key: 'Backspace',
    also: 'Delete',
    mod: true,
    scope: 'record',
  },
  backToList: { key: 'Escape', scope: 'record' },
  submitDialog: { key: 'Enter', mod: true },
}

/** Where a key works, as the shortcuts list names the group. */
export const SCOPE_GROUPS = {
  anywhere: 'Anywhere',
  list: 'Lists',
  record: 'Records',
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

// frappe-ui's KeyboardShortcut names a symbol by its key on a US keyboard
const COMBO_KEY_NAMES = {
  '/': 'Slash',
  '.': 'Period',
  '[': 'BracketLeft',
  Escape: 'Esc',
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

/** A shortcut as frappe-ui's KeyboardShortcut and CRM's ShortcutTooltip write it: `Mod+K`, `C`, `Period`. */
export function getShortcutCombo(shortcut) {
  const modifiers = [
    shortcut.mod === true && 'Mod',
    shortcut.alt === true && 'Alt',
    shortcut.shift === true && 'Shift',
  ].filter(Boolean)
  const key = COMBO_KEY_NAMES[shortcut.key] || keyLabel(shortcut.key)
  return [...modifiers, key].join('+')
}

/** Whether `event` is `shortcut`: its key, and exactly its modifiers (⌘ or Ctrl for `mod`). */
export function matchesShortcut(event, shortcut) {
  if (!event?.key || !shortcut?.key) return false
  if (shortcut.shift === 'any' && isAltGraph(event)) {
    return isTypedSymbol(event, shortcut)
  }
  const keys = [shortcut.key, shortcut.also].filter(Boolean)
  return (
    keys.some((key) => event.key.toLowerCase() === key.toLowerCase()) &&
    Boolean(event.metaKey || event.ctrlKey) === Boolean(shortcut.mod) &&
    (shortcut.shift === 'any' ||
      Boolean(event.shiftKey) === Boolean(shortcut.shift)) &&
    Boolean(event.altKey) === Boolean(shortcut.alt)
  )
}

/**
 * Whether the layout needed AltGr for the typed character: German and French
 * keyboards type `[` with it. Windows reports AltGr as Ctrl+Alt, a Mac's
 * Option types the same characters.
 */
export function isAltGraph(event, mac = isMacPlatform()) {
  if (event.getModifierState?.('AltGraph')) return true
  return mac && Boolean(event.altKey) && !event.metaKey && !event.ctrlKey
}

/** The tab index a bare 1 to 9 opens (0 to 8), else -1. ⌘1 to ⌘9 stay the browser's. */
export function getTabIndex(event) {
  const isPlain = !event.metaKey && !event.ctrlKey && !event.altKey
  return isPlain && /^[1-9]$/.test(event.key) ? Number(event.key) - 1 : -1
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

// AltGr typed the symbol: it counts as the character, with no ⌘ held
function isTypedSymbol(event, shortcut) {
  return event.key === shortcut.key && !event.metaKey && !shortcut.mod
}

function keyLabel(key) {
  if (KEY_LABELS[key]) return KEY_LABELS[key]
  return key.length === 1 ? key.toUpperCase() : key
}
