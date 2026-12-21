import { singleKeysOn } from '@/composables/singleKeys'
import { keyboardRowSupported } from '@/utils/genericListKeys'
import {
  SCOPE_GROUPS,
  SHORTCUTS,
  getShortcutKeys,
  isSingleKeyShortcut,
} from '@/utils/shortcuts'

// CRM's shortcuts by area, in the order the level lists them. A row with
// `shortcut` reads the declaration its handler reads, and lists under where
// the key works (its scope); `keys` are fixed chips.
const ENTER = { key: 'Enter' }
const MOD_ENTER = { key: 'Enter', mod: true }
const ESCAPE = { key: 'Escape' }
// the keyboard row's keys work with frappe's keyboard row and single-key shortcuts on
const hasKeyboardRow = () => keyboardRowSupported.value && singleKeysOn.value

export const SHORTCUT_LIST = [
  ['General', 'Open search', 'search', SHORTCUTS.openSearch],
  ['Anywhere', 'Create', 'plus', SHORTCUTS.create],
  ['Anywhere', 'Search in this list', 'text-search', SHORTCUTS.searchList],
  ['Anywhere', 'Go to…', 'arrow-right', SHORTCUTS.goTo],
  ['Anywhere', 'More menu', 'ellipsis', SHORTCUTS.moreMenu],
  ['Anywhere', 'Collapse sidebar', 'panel-left', SHORTCUTS.toggleSidebar],
  ['Anywhere', 'Step back', 'undo-2', SHORTCUTS.stepBack],
  ['Anywhere', 'Show keyboard shortcuts', 'keyboard', SHORTCUTS.showShortcuts],
  ['Search', 'Move between results', 'arrow-up-down', null, ['↑', '↓']],
  ['Search', 'Run the highlighted row', 'corner-down-left', ENTER],
  ['Search', 'Open in new tab', 'external-link', MOD_ENTER],
  ['Search', 'Find the text in the list', 'list', SHORTCUTS.findInList],
  ['Search', 'Ask Flow or search a type', 'sparkles', { key: 'Tab' }],
  ['Search', "A record's actions", 'chevron-right', { key: 'ArrowRight' }],
  ['Search', 'Back', 'arrow-left', { key: 'Backspace' }],
  ['Search', 'Clear or close', 'x', ESCAPE],
  ['Records', 'Save', 'save', SHORTCUTS.save],
  ['Records', 'Open a tab by its number', 'panels-top-left', SHORTCUTS.openTab],
  ['Records', 'Assign', 'user-plus', SHORTCUTS.assign],
  ['Records', 'Assign to me', 'user-check', SHORTCUTS.assignToMe],
  ['Records', 'Change status', 'circle-dot', SHORTCUTS.status],
  ['Records', 'Email', 'mail', SHORTCUTS.email],
  ['Records', 'Comment', 'message-square', SHORTCUTS.comment],
  ['Records', 'New note', 'notebook-pen', SHORTCUTS.note],
  ['Records', 'New task', 'square-check', SHORTCUTS.task],
  ['Records', 'Log a call', 'phone', SHORTCUTS.logCall],
  ['Records', 'Attach a file', 'paperclip', SHORTCUTS.attach],
  ['Records', 'Find a field', 'search', SHORTCUTS.findField],
  ['Records', 'Delete', 'trash-2', SHORTCUTS.deleteRecord],
  ['Records', 'Back to the list', 'arrow-left', SHORTCUTS.backToList],
  [
    'Lists',
    'Move down / up',
    'arrow-up-down',
    SHORTCUTS.moveDown,
    ['J', 'K'],
    hasKeyboardRow,
  ],
  [
    'Lists',
    'Open',
    'corner-down-left',
    SHORTCUTS.openRow,
    null,
    hasKeyboardRow,
  ],
  [
    'Lists',
    'Open in a new tab',
    'external-link',
    SHORTCUTS.openRowInNewTab,
    null,
    hasKeyboardRow,
  ],
  ['Lists', 'Select the row', 'square-check', SHORTCUTS.selectRow],
  ['Lists', 'Select up to that row', 'list-checks', SHORTCUTS.selectRange],
  ['Lists', 'Filter', 'list-filter', SHORTCUTS.filter],
  ['Lists', 'Switch view', 'panels-top-left', SHORTCUTS.switchView],
  ['Lists', 'Refresh', 'refresh-cw', SHORTCUTS.refresh],
  ['Lists', 'Select all loaded rows', 'list-checks', SHORTCUTS.selectAll],
  ['Lists', 'Assign the selection', 'user-plus', SHORTCUTS.assignSelection],
  ['Lists', 'Delete the selection', 'trash-2', SHORTCUTS.deleteSelection],
  [
    'Inbox',
    'Next / previous item',
    'arrow-up-down',
    SHORTCUTS.inboxNext,
    ['J', 'K'],
  ],
  ['Inbox', 'Done', 'check', SHORTCUTS.inboxDone],
  ['Inbox', 'Snooze', 'alarm-clock', SHORTCUTS.inboxSnooze],
  ['Inbox', 'Reply', 'reply', SHORTCUTS.inboxReply],
  ['Inbox', 'Show or hide details', 'panel-right', SHORTCUTS.inboxDetails],
  ['Inbox', 'Discard an unmatched sender', 'x', SHORTCUTS.inboxDiscard],
  ['Inbox', 'Link to a lead or deal', 'link', SHORTCUTS.inboxLink],
  ['Writing', 'Send the email or comment', 'send', MOD_ENTER],
  [
    'Writing',
    "Press a dialog's main button",
    'corner-down-left',
    SHORTCUTS.submitDialog,
  ],
  ['Calendar', 'New event', 'calendar-plus', SHORTCUTS.newEvent],
  ['Calendar', 'Edit the open event', 'pencil', ENTER],
  ['Calendar', 'Duplicate the open event', 'copy', SHORTCUTS.duplicateEvent],
  ['Calendar', 'Delete the open event', 'trash-2', { key: 'Backspace' }],
  ['Calendar', 'Close the event', 'x', ESCAPE],
  ['Settings', 'Save', 'save', SHORTCUTS.save],
].map(([area, title, icon, shortcut, keys, when]) => ({
  area: getArea(area, shortcut),
  title,
  icon,
  shortcut,
  keys,
  when,
}))

// the groups in the order the level lists them: this page's script keys
// first; an app's own come after
const AREA_ORDER = [
  SCOPE_GROUPS.page,
  'Anywhere',
  'Lists',
  'Records',
  'Inbox',
  'Search',
  'Writing',
  'Calendar',
  'Settings',
]

/**
 * The level's rows: each shortcut with its keys, in a group per area. `extra`
 * adds other rows that have a shortcut (an app's commands, this page's script
 * actions), under their group. With single-key shortcuts off (Preferences),
 * only the keys that still work are listed.
 */
export function shortcutRows(extra = [], mac) {
  const rows = [
    ...SHORTCUT_LIST,
    ...extra
      .filter((command) => command.shortcut)
      .map((command) => ({ ...command, area: command.group })),
  ].filter(
    (row) =>
      (!row.when || row.when()) &&
      (singleKeysOn.value ||
        !row.shortcut ||
        !isSingleKeyShortcut(row.shortcut)),
  )
  return sortByArea(rows).map((row, index) => {
    const keys = row.keys || getShortcutKeys(row.shortcut, mac)
    return {
      id: `shortcut-${index}`,
      title: row.title,
      group: row.area,
      icon: row.icon,
      keys,
      ...(row.shortcut?.sequence && { keysNote: 'then a letter' }),
      ...(row.shortcut === SHORTCUTS.moveDown && { keysNote: 'or ↓ ↑' }),
      keywords: [row.area, ...keys].join(' '),
      keepOpen: true,
    }
  })
}

// Settings' Save is the same keys as a record's, so it keeps its own area;
// 'General' is the area rows named before scopes, listed under Anywhere
function getArea(area, shortcut) {
  if (area === 'General') return SCOPE_GROUPS.anywhere
  return area === 'Settings' ? area : SCOPE_GROUPS[shortcut?.scope] || area
}

function sortByArea(rows) {
  const rank = (row) => {
    const index = AREA_ORDER.indexOf(row.area)
    return index < 0 ? AREA_ORDER.length : index
  }
  return rows.toSorted((one, other) => rank(one) - rank(other))
}

/**
 * The "Keyboard shortcuts" row, which opens the list; none on a phone, which
 * has no keyboard.
 */
export function shortcutsCommand({ phone, extra = [] }) {
  if (phone) return null
  return {
    id: 'keyboard-shortcuts',
    title: 'Keyboard shortcuts',
    group: 'Help',
    icon: 'keyboard',
    keywords: 'keys hotkeys help',
    shortcut: SHORTCUTS.showShortcuts,
    placeholder: 'Search shortcuts',
    children: () => shortcutRows(extra),
  }
}
