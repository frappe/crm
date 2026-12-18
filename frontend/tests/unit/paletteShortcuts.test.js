import { createApp, h } from 'vue'
import {
  SHORTCUTS,
  getModKey,
  getShortcutKeys,
  isMacPlatform,
  matchesShortcut,
} from '@/utils/shortcuts'
import {
  SHORTCUT_LIST,
  shortcutRows,
  shortcutsCommand,
} from '@/components/CommandPalette/shortcutsList'
import { singleKeysOn } from '@/composables/singleKeys'
import { keyboardRowSupported } from '@/utils/genericListKeys'

const { default: CommandPaletteRow } = await import(
  '@/components/CommandPalette/CommandPaletteRow.vue'
)

// the keydown a shortcut is, as a Mac or a PC sends it
function keydown(shortcut, { mac = false } = {}) {
  return {
    key: shortcut.shift ? shortcut.key.toUpperCase() : shortcut.key,
    metaKey: Boolean(shortcut.mod && mac),
    ctrlKey: Boolean(shortcut.mod && !mac),
    shiftKey: Boolean(shortcut.shift),
    altKey: Boolean(shortcut.alt),
    target: document.body,
  }
}

function renderRow(command, props = {}) {
  const root = document.createElement('div')
  const app = createApp({
    render: () => h(CommandPaletteRow, { command, active: false, ...props }),
  })
  app.config.globalProperties.__ = (text) => text
  app.mount(root)
  return root
}

const chips = (root) =>
  [...root.querySelectorAll('kbd')].map((kbd) => kbd.textContent.trim())

describe('the platform', () => {
  it('is a Mac by platform or by user agent data', () => {
    expect(isMacPlatform({ platform: 'MacIntel' })).toBe(true)
    expect(isMacPlatform({ platform: 'iPhone' })).toBe(true)
    expect(isMacPlatform({ userAgentData: { platform: 'macOS' } })).toBe(true)
    expect(isMacPlatform({ platform: 'Win32' })).toBe(false)
    expect(isMacPlatform({ platform: 'Linux x86_64' })).toBe(false)
    expect(isMacPlatform(undefined)).toBe(false)
  })

  it('names the keys as the platform does', () => {
    expect(getShortcutKeys(SHORTCUTS.openSearch, true)).toEqual(['⌘', 'K'])
    expect(getShortcutKeys(SHORTCUTS.openSearch, false)).toEqual(['Ctrl', 'K'])
    expect(getShortcutKeys(SHORTCUTS.findInList, true)).toEqual(['⇧', '↵'])
    expect(getShortcutKeys(SHORTCUTS.findInList, false)).toEqual(['Shift', '↵'])
    expect(getShortcutKeys({ key: 'j', mod: true, alt: true }, false)).toEqual([
      'Ctrl',
      'Alt',
      'J',
    ])
    expect(getShortcutKeys({ key: 'Escape' }, true)).toEqual(['esc'])
    expect(getModKey(true)).toBe('⌘')
    expect(getModKey(false)).toBe('Ctrl')
  })
})

describe('matchesShortcut', () => {
  it('takes ⌘ or Ctrl for mod, and exactly the declared modifiers', () => {
    const save = SHORTCUTS.save
    expect(matchesShortcut(keydown(save, { mac: true }), save)).toBe(true)
    expect(matchesShortcut(keydown(save), save)).toBe(true)
    expect(matchesShortcut({ ...keydown(save), key: 'S' }, save)).toBe(true)
    expect(matchesShortcut({ ...keydown(save), shiftKey: true }, save)).toBe(
      false,
    )
    expect(matchesShortcut({ ...keydown(save), altKey: true }, save)).toBe(
      false,
    )
    expect(matchesShortcut({ key: 's' }, save)).toBe(false)
    expect(matchesShortcut({}, save)).toBe(false)
  })
})

describe('a row with a shortcut', () => {
  it('shows the declared keys at its end on a computer', () => {
    const root = renderRow({
      title: 'Save',
      subtitle: 'Unsaved changes',
      shortcut: SHORTCUTS.save,
    })
    expect(chips(root)).toEqual(getShortcutKeys(SHORTCUTS.save))
    // the keys come after the note, so they line up at the row's end
    expect(root.firstElementChild.lastElementChild.tagName).toBe('KBD')
  })

  it('shows no keys on a phone', () => {
    const root = renderRow(
      { title: 'Save', shortcut: SHORTCUTS.save },
      { touch: true },
    )
    expect(chips(root)).toEqual([])
  })

  it('keeps fixed keys before a declared shortcut', () => {
    const root = renderRow({ title: 'Other types', keys: ['Tab'] })
    expect(chips(root)).toEqual(['Tab'])
  })
})

describe('the shortcuts list', () => {
  beforeEach(() => (keyboardRowSupported.value = true))
  afterEach(() => {
    keyboardRowSupported.value = false
    singleKeysOn.value = true
  })

  it('lists every shortcut with its keys, in a group per area', () => {
    const rows = shortcutRows([], false)
    expect(rows).toHaveLength(SHORTCUT_LIST.length)
    expect(rows[0]).toMatchObject({
      title: 'Open search',
      group: 'Anywhere',
      keys: ['Ctrl', 'K'],
    })
    expect([...new Set(rows.map((row) => row.group))]).toEqual([
      'Anywhere',
      'Lists',
      'Records',
      'Inbox',
      'Search',
      'Writing',
      'Calendar',
      'Settings',
    ])
    expect(rows.every((row) => row.keys.length && row.keepOpen)).toBe(true)
  })

  it("is searched by title, area and keys, and names a Mac's keys", () => {
    const save = shortcutRows([], true).find((row) => row.group === 'Records')
    expect(save.keys).toEqual(['⌘', 'S'])
    expect(save.keywords).toBe('Records ⌘ S')
  })

  it("adds an app's commands that have a shortcut, under their group", () => {
    const rows = shortcutRows(
      [
        {
          title: 'Start a call',
          group: 'Telephony',
          icon: 'phone',
          shortcut: { key: 'j', mod: true, shift: true },
        },
        { title: 'No keys', group: 'Telephony' },
      ],
      false,
    )
    expect(rows.at(-1)).toMatchObject({
      title: 'Start a call',
      group: 'Telephony',
      icon: 'phone',
      keys: ['Ctrl', 'Shift', 'J'],
    })
    expect(rows.some((row) => row.title === 'No keys')).toBe(false)
  })

  it('opens from a Help row, never on a phone', () => {
    const command = shortcutsCommand({ phone: false })
    expect(command).toMatchObject({
      title: 'Keyboard shortcuts',
      group: 'Help',
      placeholder: 'Search shortcuts',
    })
    expect(command.children()).toHaveLength(SHORTCUT_LIST.length)
    expect(shortcutsCommand({ phone: true })).toBeNull()
  })

  const KEYBOARD_ROW_TITLES = ['Move down / up', 'Open', 'Open in a new tab']
  const titlesIn = (rows) =>
    rows.filter((row) => row.group === 'Lists').map((row) => row.title)

  it('lists the keyboard row keys with the arrows noted', () => {
    const rows = shortcutRows([], true)
    expect(titlesIn(rows)).toEqual(expect.arrayContaining(KEYBOARD_ROW_TITLES))
    expect(rows.find((row) => row.title === 'Move down / up')).toMatchObject({
      keys: ['J', 'K'],
      keysNote: 'or ↓ ↑',
    })
    expect(rows.find((row) => row.title === 'Open in a new tab').keys).toEqual([
      '⌘',
      '↵',
    ])
  })

  it('leaves the keyboard row keys out on a frappe without it, or with single keys off', () => {
    keyboardRowSupported.value = false
    expect(titlesIn(shortcutRows([], false))).not.toContain('Open')
    keyboardRowSupported.value = true
    singleKeysOn.value = false
    const titles = titlesIn(shortcutRows([], false))
    KEYBOARD_ROW_TITLES.forEach((title) => expect(titles).not.toContain(title))
  })
})
