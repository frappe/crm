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
  // the keyboard row (frappe's List): J and K, or the arrows
  moveDown: { key: 'j', also: 'ArrowDown', scope: 'list' },
  moveUp: { key: 'k', also: 'ArrowUp', scope: 'list' },
  openRow: { key: 'Enter', scope: 'list' },
  openRowInNewTab: { key: 'Enter', mod: true, scope: 'list' },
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
  findField: { key: 'j', mod: true, scope: 'record' },
  deleteRecord: {
    key: 'Backspace',
    also: 'Delete',
    mod: true,
    scope: 'record',
  },
  backToList: { key: 'Escape', scope: 'record' },
  submitDialog: { key: 'Enter', mod: true },
  // the Inbox's open item
  inboxDone: { key: 'e', scope: 'inbox' },
  inboxSnooze: { key: 'h', scope: 'inbox' },
  inboxReply: { key: 'r', scope: 'inbox' },
  inboxNext: { key: 'j', scope: 'inbox' },
  inboxPrevious: { key: 'k', scope: 'inbox' },
  // the details panel, right of the pane, as [ folds the sidebar on the left
  inboxDetails: { key: ']', shift: 'any', scope: 'inbox' },
  // an open Unmatched sender
  inboxDiscard: { key: 'e', scope: 'inbox' },
  inboxLink: { key: 'l', scope: 'inbox' },
}

/** Where a key works, as the shortcuts list names the group; `page`: a page script's action. */
export const SCOPE_GROUPS = {
  anywhere: 'Anywhere',
  list: 'Lists',
  record: 'Records',
  inbox: 'Inbox',
  page: 'This page',
}

const LETTER = /^[a-z]$/i
const MODIFIER_NAMES = { shift: 'shift', mod: 'mod', cmd: 'mod', ctrl: 'mod' }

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

/** Whether a shortcut is one key with no ⌘ / Ctrl: a letter, a digit or a symbol, Shift allowed. */
export function isSingleKeyShortcut(shortcut) {
  if (!shortcut?.key || shortcut.mod) return false
  return shortcut.key.length === 1 || shortcut.key === SHORTCUTS.openTab.key
}

/** isSingleKeyShortcut for a combo as ShortcutTooltip takes it: `C`, `Period`, `Shift+P`, not `Mod+K` or `Esc`. */
export function isSingleKeyCombo(combo) {
  const parts = String(combo || '').split('+')
  const key = parts.pop()
  if (parts.some((part) => !/^shift$/i.test(part))) return false
  const symbols = Object.values(COMBO_KEY_NAMES).filter(
    (name) => name !== 'Esc',
  )
  return (
    key.length === 1 || key === SHORTCUTS.openTab.key || symbols.includes(key)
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

/**
 * A key as a page script writes it, `'Shift+P'` or `'Mod+Shift+P'` (Mod is ⌘
 * on a Mac, Ctrl elsewhere; Cmd and Ctrl also name it), as a shortcut; null
 * when the text is no key. getShortcutProblem says whether CRM takes it.
 */
export function parseShortcut(text) {
  if (typeof text !== 'string' || !text.trim()) return null
  const parts = text.split('+').map((part) => part.trim())
  const key = parts.pop()
  if (!key) return null
  const shortcut = { key: key.length === 1 ? key.toLowerCase() : key }
  for (const part of parts) {
    const name = MODIFIER_NAMES[part.toLowerCase()]
    if (!name || shortcut[name]) return null
    shortcut[name] = true
  }
  return shortcut
}

/**
 * Why a page script's or another app's key cannot run, or null. A script
 * takes Shift + a letter; with `allowMod` (an app's command) also Mod + Shift
 * + a letter. A bare letter is CRM's own, ⌘ / Ctrl with a letter alone is the
 * browser's or the editor's, and a key in SHORTCUTS or in `taken` is in use.
 */
export function getShortcutProblem(
  shortcut,
  { allowMod = false, taken = [] } = {},
) {
  const form = allowMod ? 'Shift+P or Mod+Shift+P' : 'Shift+P'
  if (!shortcut || !LETTER.test(shortcut.key) || shortcut.alt)
    return `must be Shift and one letter, such as ${form}`
  const name = getShortcutCombo(shortcut)
  if (!shortcut.shift && !shortcut.mod)
    return `${name} is a bare letter, which CRM keeps for its own keys: use Shift+${keyLabel(shortcut.key)}`
  if (shortcut.mod && !allowMod)
    return `${name} takes ⌘ or Ctrl, which the browser and the editors keep: use Shift+${keyLabel(shortcut.key)}`
  if (shortcut.mod && !shortcut.shift)
    return `${name} needs Shift too, so it never takes a key the user types or edits with`
  if (Object.values(SHORTCUTS).some((other) => isSameShortcut(shortcut, other)))
    return `${name} is a key CRM already uses`
  if (taken.some((other) => isSameShortcut(shortcut, other)))
    return `${name} is already in use`
  return null
}

// AltGr typed the symbol: it counts as the character, with no ⌘ held
function isTypedSymbol(event, shortcut) {
  return event.key === shortcut.key && !event.metaKey && !shortcut.mod
}

function keyLabel(key) {
  if (KEY_LABELS[key]) return KEY_LABELS[key]
  return key.length === 1 ? key.toUpperCase() : key
}
