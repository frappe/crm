import { nextTick } from 'vue'
import { addShortcut } from '@/utils/shortcutEngine'
import {
  SHORTCUTS,
  getShortcutCombo,
  getShortcutProblem,
  isSingleKeyCombo,
  isSingleKeyShortcut,
  matchesShortcut,
  parseShortcut,
} from '@/utils/shortcuts'
import { singleKeysOn } from '@/composables/singleKeys'
import {
  checkShortcutKeys,
  getActionShortcut,
} from '@/pageScripts/shortcutRules'
import { toHeaderItem } from '@/pageScripts/items'
import { getAppPaletteCommands } from '@/components/CommandPalette/appCommands'
import { shortcutRows } from '@/components/CommandPalette/shortcutsList'
import { getViewsProblems } from '@/pageFiles/views'
import { getGoToLetters } from '@/utils/goTo'

vi.mock('@/composables/phone', () => ({ isPhone: { value: false } }))
vi.mock('@/utils/dialogs', () => ({ isDialogOpen: () => false }))

function press(key, init = {}) {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  })
  document.body.dispatchEvent(event)
  return event
}

function check(value) {
  const problems = []
  checkShortcutKeys(value, (problem) => problems.push(problem))
  return problems.map((problem) => [problem.path, problem.code])
}

afterEach(() => {
  singleKeysOn.value = true
})

describe('a page script action key', () => {
  it('reads Shift and a letter, Mod and Cmd alike', () => {
    expect(parseShortcut('Shift+P')).toEqual({ key: 'p', shift: true })
    expect(parseShortcut('cmd+shift+j')).toEqual({
      key: 'j',
      mod: true,
      shift: true,
    })
    expect(parseShortcut('Shift+Shift+P')).toBeNull()
    expect(parseShortcut('Hyper+P')).toBeNull()
    expect(parseShortcut('')).toBeNull()
  })

  it('takes only Shift and one letter that CRM leaves free', () => {
    expect(getShortcutProblem(parseShortcut('Shift+P'))).toBeNull()
    expect(getShortcutProblem(parseShortcut('P'))).toContain('bare letter')
    expect(getShortcutProblem(parseShortcut('Shift+X'))).toContain(
      'a key CRM already uses',
    )
    expect(getShortcutProblem(parseShortcut('Mod+Shift+P'))).toContain(
      'Shift+P',
    )
    expect(getShortcutProblem(parseShortcut('Shift+1'))).toContain('one letter')
  })

  it('binds on the page as Shift+P, in the "This page" group', () => {
    const shortcut = getActionShortcut('Shift+P')
    expect(shortcut.scope).toBe('page')
    expect(getShortcutCombo(shortcut)).toBe('Shift+P')
    expect(matchesShortcut({ key: 'P', shiftKey: true }, shortcut)).toBe(true)
    expect(getActionShortcut('P')).toBeUndefined()
  })

  it('reaches the header button and the items of its menu', () => {
    const action = () => () => {}
    const button = toHeaderItem(
      { name: 'quote', label: 'Quote', run: 'x.y', shortcut: 'Shift+Q' },
      action,
    )
    expect(button.shortcut).toMatchObject({ key: 'q', shift: true })
    const menu = toHeaderItem(
      {
        name: 'more',
        label: 'More',
        items: [{ name: 'a', label: 'A', run: 'x.y', shortcut: 'Shift+A' }],
      },
      action,
    )
    expect(menu.items[0].shortcut).toMatchObject({ key: 'a', shift: true })
    expect(toHeaderItem({ name: 'b', run: 'x.y' }, action)).not.toHaveProperty(
      'shortcut',
    )
  })
})

describe('the checker on action keys', () => {
  it('takes a key per action', () => {
    expect(
      check({
        header: { quote: { shortcut: 'Shift+Q' } },
        quickActions: { ping: { shortcut: 'Shift+P' } },
      }),
    ).toEqual([])
  })

  it('refuses a bare letter, Shift+X and a ⌘ key', () => {
    expect(
      check({
        header: {
          one: { shortcut: 'P' },
          two: { shortcut: 'Shift+X' },
          three: { shortcut: 'Mod+K' },
        },
      }),
    ).toEqual([
      ['header.one.shortcut', 'bad_shortcut'],
      ['header.two.shortcut', 'bad_shortcut'],
      ['header.three.shortcut', 'bad_shortcut'],
    ])
  })

  it('refuses two actions of one script with the same key, in a menu too', () => {
    expect(
      check({
        header: {
          quote: { shortcut: 'Shift+Q' },
          more: { items: { again: { shortcut: 'shift+q' } } },
        },
        quickActions: { other: { shortcut: 'Shift+Q' } },
      }),
    ).toEqual([
      ['header.more.items.again.shortcut', 'same_shortcut'],
      ['quickActions.other.shortcut', 'same_shortcut'],
    ])
  })
})

describe("another app's command key", () => {
  const command = (shortcut) => ({
    run: () => {},
    palette: { title: 'Ping', shortcut },
  })

  it('may be Shift and a letter, or Mod and Shift and a letter', () => {
    const rows = getAppPaletteCommands({
      sales: {
        one: command({ key: 'p', shift: true }),
        two: command({ key: 'j', mod: true, shift: true }),
      },
    })
    expect(rows).toHaveLength(2)
  })

  it('is never a bare letter, Shift+X or a key with Alt', () => {
    const report = vi.fn()
    const rows = getAppPaletteCommands(
      {
        sales: {
          one: command({ key: 'p' }),
          two: command({ key: 'x', shift: true }),
          three: command({ key: 'j', mod: true, alt: true }),
        },
      },
      { report },
    )
    expect(rows).toEqual([])
    expect(report).toHaveBeenCalledTimes(3)
  })
})

describe('single-key shortcuts off (Preferences)', () => {
  it('turns off letters, digits, symbols and Shift+letter; ⌘ keys and Esc stay', () => {
    const letter = vi.fn()
    const shiftLetter = vi.fn()
    const symbol = vi.fn()
    const mod = vi.fn()
    const escape = vi.fn()
    const removers = [
      addShortcut({ shortcut: SHORTCUTS.create, action: letter }),
      addShortcut({ shortcut: { key: 'p', shift: true }, action: shiftLetter }),
      addShortcut({ shortcut: SHORTCUTS.moreMenu, action: symbol }),
      addShortcut({ shortcut: SHORTCUTS.openSearch, action: mod }),
      addShortcut({ shortcut: SHORTCUTS.stepBack, action: escape }),
    ]
    singleKeysOn.value = false
    press('c')
    press('P', { shiftKey: true })
    press('.')
    press('k', { ctrlKey: true })
    press('Escape')
    for (const off of [letter, shiftLetter, symbol])
      expect(off).not.toHaveBeenCalled()
    expect(mod).toHaveBeenCalledOnce()
    expect(escape).toHaveBeenCalledOnce()
    singleKeysOn.value = true
    press('c')
    expect(letter).toHaveBeenCalledOnce()
    removers.forEach((remove) => remove())
  })

  it('hides those keys from tooltips and the shortcuts list', async () => {
    expect(isSingleKeyCombo('C')).toBe(true)
    expect(isSingleKeyCombo('Shift+P')).toBe(true)
    expect(isSingleKeyCombo('Period')).toBe(true)
    expect(isSingleKeyCombo('Mod+K')).toBe(false)
    expect(isSingleKeyCombo('Esc')).toBe(false)
    expect(isSingleKeyShortcut(SHORTCUTS.openTab)).toBe(true)
    expect(isSingleKeyShortcut(SHORTCUTS.deleteRecord)).toBe(false)
    const titles = () => shortcutRows([], false).map((row) => row.title)
    expect(titles()).toContain('Create')
    singleKeysOn.value = false
    await nextTick()
    expect(titles()).not.toContain('Create')
    expect(titles()).toContain('Open search')
    expect(titles()).toContain('Step back')
  })

  it("lists this page's script keys first, under This page", () => {
    const rows = shortcutRows(
      [
        {
          title: 'Quote',
          group: 'This page',
          shortcut: getActionShortcut('Shift+Q'),
        },
      ],
      false,
    )
    expect(rows[0]).toMatchObject({
      title: 'Quote',
      group: 'This page',
      keys: ['Shift', 'Q'],
    })
  })
})

describe('a sidebar row names its Go to letter', () => {
  it("in its doctype's views.json, one letter", () => {
    expect(getViewsProblems({ goTo: 'P' })).toEqual([])
    expect(getViewsProblems({ goTo: 'PX' })[0].path).toBe('goTo')
  })

  it('and a letter another row took falls back to a free one', () => {
    const letters = getGoToLetters([
      { title: 'Leads', goTo: 'L' },
      { title: 'Products', goTo: 'P' },
      { title: 'Lists', goTo: 'L' },
    ])
    expect(letters).toEqual(['l', 'p', 'i'])
  })
})
