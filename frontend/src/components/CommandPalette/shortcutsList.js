import { SHORTCUTS, getShortcutKeys } from '@/utils/shortcuts'

// CRM's shortcuts by area, in the order the level lists them. A row with
// `shortcut` reads the declaration its handler reads; `keys` are fixed chips.
const ENTER = { key: 'Enter' }
const MOD_ENTER = { key: 'Enter', mod: true }
const ESCAPE = { key: 'Escape' }

export const SHORTCUT_LIST = [
  ['General', 'Open search', 'search', SHORTCUTS.openSearch],
  ['General', 'Show keyboard shortcuts', 'keyboard', SHORTCUTS.showShortcuts],
  ['Search', 'Move between results', 'arrow-up-down', null, ['↑', '↓']],
  ['Search', 'Run the highlighted row', 'corner-down-left', ENTER],
  ['Search', 'Open in new tab', 'external-link', MOD_ENTER],
  ['Search', 'Find the text in the list', 'list', SHORTCUTS.findInList],
  ['Search', 'Ask Flow or search a type', 'sparkles', { key: 'Tab' }],
  ['Search', "A record's actions", 'chevron-right', { key: 'ArrowRight' }],
  ['Search', 'Back', 'arrow-left', { key: 'Backspace' }],
  ['Search', 'Clear or close', 'x', ESCAPE],
  ['Records', 'Save', 'save', SHORTCUTS.save],
  [
    'Lists',
    'Select the row under the pointer',
    'square-check',
    SHORTCUTS.selectRow,
  ],
  ['Lists', 'Select up to that row', 'list-checks', SHORTCUTS.selectRange],
  ['Lists', 'More actions for the selection', 'ellipsis', SHORTCUTS.bulkMenu],
  ['Lists', 'Clear the selection', 'x', ESCAPE],
  ['Writing', 'Send the email or comment', 'send', MOD_ENTER],
  ['Writing', 'Create from a dialog', 'plus', MOD_ENTER],
  ['Calendar', 'New event', 'calendar-plus', SHORTCUTS.newEvent],
  ['Calendar', 'Edit the open event', 'pencil', ENTER],
  ['Calendar', 'Duplicate the open event', 'copy', SHORTCUTS.duplicateEvent],
  ['Calendar', 'Delete the open event', 'trash-2', { key: 'Backspace' }],
  ['Calendar', 'Close the event', 'x', ESCAPE],
  ['Settings', 'Save', 'save', SHORTCUTS.save],
].map(([area, title, icon, shortcut, keys]) => ({
  area,
  title,
  icon,
  shortcut,
  keys,
}))

/**
 * The level's rows: each shortcut with its keys, in a group per area. `extra`
 * adds other rows that have a shortcut (an app's commands), under their group.
 */
export function shortcutRows(extra = [], mac) {
  const rows = [
    ...SHORTCUT_LIST,
    ...extra
      .filter((command) => command.shortcut)
      .map((command) => ({ ...command, area: command.group })),
  ]
  return rows.map((row, index) => {
    const keys = row.keys || getShortcutKeys(row.shortcut, mac)
    return {
      id: `shortcut-${index}`,
      title: row.title,
      group: row.area,
      icon: row.icon,
      keys,
      keywords: [row.area, ...keys].join(' '),
      keepOpen: true,
    }
  })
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
