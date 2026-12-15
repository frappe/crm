import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'

const confirm = vi.fn()
vi.mock('frappe-ui', () => ({ dialog: { confirm: (o) => confirm(o) } }))
vi.mock('@/components/GenericRecord/customize/menuFocus', () => ({
  afterMenuCloses: (callback) => callback(),
}))

const {
  addTab,
  hasTabRow,
  moveSectionInTab,
  moveFieldToTab,
  moveSectionToTab,
  moveTab,
  orderTabs,
  removeTab,
  sectionsOf,
  tabLabel,
} = await import('@/components/CustomizeDialog/tabMoves')
const { useLayoutTabs } = await import(
  '@/components/CustomizeDialog/useLayoutTabs'
)
const { moveToTabItem, useTabMenus } = await import(
  '@/components/CustomizeDialog/tabMenus'
)

function section(name, tab, ...fields) {
  return {
    name,
    label: name,
    tab,
    collapsed: false,
    columns: [{ name: `${name}_0`, label: '', fields }],
  }
}
const names = (items) => items.map((item) => item.name)
const NEW_SECTION = { label: 'New section', columns: 2 }

describe('tab moves', () => {
  it('draws a tab row for two tabs, or one with a name', () => {
    expect(hasTabRow([{ name: 'a', label: '' }])).toBe(false)
    expect(hasTabRow([{ name: 'a', label: 'Overview' }])).toBe(true)
    expect(hasTabRow([{ name: 'a' }, { name: 'b' }])).toBe(true)
    expect(tabLabel({ name: 'a', label: '' })).toBe('Details')
  })

  it('adds a tab last with one empty section; the unnamed first tab reads Details', () => {
    const tabs = [{ name: 'first', label: '' }]
    const sections = [section('deal', 'first', 'status')]

    const tab = addTab(tabs, sections, null, {
      label: 'New tab',
      section: NEW_SECTION,
    })

    expect(tabs.map((t) => t.label)).toEqual(['Details', 'New tab'])
    expect(tabs[1]).toBe(tab)
    const [added] = sectionsOf(sections, tab.name)
    expect(added).toMatchObject({ label: 'New section', tab: tab.name })
    expect(added.columns).toHaveLength(2)
    expect(added.columns.every((column) => !column.fields.length)).toBe(true)
  })

  it('adds a tab after the tab given, with a name no other tab has', () => {
    const tabs = [
      { name: 'a', label: 'A' },
      { name: 'b', label: 'B' },
    ]
    const tab = addTab(tabs, [], 0, { label: 'New tab', section: NEW_SECTION })
    expect(names(tabs)).toEqual(['a', tab.name, 'b'])
    expect(['a', 'b']).not.toContain(tab.name)
    expect(tabs[0].label).toBe('A')
  })

  it('moves a tab, not past the ends, and orders tabs as a drag leaves them', () => {
    const tabs = [{ name: 'a' }, { name: 'b' }, { name: 'c' }]
    expect(moveTab(tabs, 0, -1)).toBe(0)
    expect(moveTab(tabs, 0, 1)).toBe(1)
    expect(names(tabs)).toEqual(['b', 'a', 'c'])
    orderTabs(tabs, ['c', 'b', 'a'])
    expect(names(tabs)).toEqual(['c', 'b', 'a'])
  })

  it('removes a tab with its sections and gives back their fields', () => {
    const tabs = [
      { name: 'a', label: 'A' },
      { name: 'b', label: 'B' },
      { name: 'c', label: 'C' },
    ]
    const sections = [
      section('one', 'a', 'status'),
      section('two', 'b', 'value', 'probability'),
      section('three', 'c'),
    ]
    expect(removeTab(tabs, sections, 'b')).toEqual(['value', 'probability'])
    expect(names(tabs)).toEqual(['a', 'c'])
    expect(names(sections)).toEqual(['one', 'three'])
  })

  it('keeps the last tab; with one tab left it loses its name', () => {
    const tabs = [
      { name: 'a', label: 'Details' },
      { name: 'b', label: 'New tab' },
    ]
    const sections = [section('one', 'a', 'status')]
    expect(removeTab(tabs, sections, 'b')).toEqual([])
    expect(tabs).toEqual([{ name: 'a', label: '' }])
    expect(removeTab(tabs, sections, 'a')).toEqual([])
    expect(names(tabs)).toEqual(['a'])
    expect(names(sections)).toEqual(['one'])
  })

  it('moves a section to the end of another tab', () => {
    const sections = [
      section('one', 'a'),
      section('two', 'b'),
      section('three', 'a'),
    ]
    moveSectionToTab(sections, sections[0], 'b')
    expect(names(sectionsOf(sections, 'b'))).toEqual(['two', 'one'])
    expect(names(sectionsOf(sections, 'a'))).toEqual(['three'])
  })

  it('moves a section up and down among its own tab’s sections only', () => {
    const sections = [
      section('one', 'a'),
      section('other', 'b'),
      section('two', 'a'),
    ]
    expect(moveSectionInTab(sections, sections[0], -1)).toBe(false)
    expect(moveSectionInTab(sections, sections[0], 1)).toBe(true)
    expect(names(sectionsOf(sections, 'a'))).toEqual(['two', 'one'])
    expect(sections[1].name).toBe('other')
  })

  it('moves a field to the end of another tab: its last section', () => {
    const sections = [
      section('one', 'a', 'status', 'owner'),
      section('two', 'b', 'website'),
      section('three', 'b', 'phone'),
    ]
    moveFieldToTab(sections, 'owner', 'b', NEW_SECTION)
    expect(sections.map((one) => one.columns[0].fields)).toEqual([
      ['status'],
      ['website'],
      ['phone', 'owner'],
    ])
    // already on that tab: stays where it is
    moveFieldToTab(sections, 'website', 'b', NEW_SECTION)
    expect(sections[1].columns[0].fields).toEqual(['website'])
  })

  it('moves a field to a tab with no sections into a new one there', () => {
    const sections = [section('one', 'a', 'status')]
    moveFieldToTab(sections, 'status', 'b', NEW_SECTION)
    expect(sections).toHaveLength(2)
    expect(sections[1]).toMatchObject({ tab: 'b', label: 'New section' })
    expect(sections[1].columns.flatMap((one) => one.fields)).toEqual(['status'])
  })
})

function makeEditor(tabs, sections) {
  const state = reactive({ tabs, sections })
  const selection = ref(null)
  return {
    state,
    selection,
    tabs: useLayoutTabs(state, selection, () => NEW_SECTION),
  }
}

describe('the open tab', () => {
  let editor
  beforeEach(() => {
    editor = makeEditor(
      [
        { name: 'a', label: 'Overview' },
        { name: 'b', label: 'More' },
      ],
      [section('one', 'a', 'status'), section('two', 'b', 'website')],
    )
  })

  it('shows the first tab’s sections; a click opens a tab, a second click selects it', () => {
    const { tabs, state, selection } = editor
    expect(names(tabs.shown.value)).toEqual(['one'])
    tabs.click(state.tabs[1])
    expect(names(tabs.shown.value)).toEqual(['two'])
    expect(selection.value).toBe(null)
    tabs.click(state.tabs[1])
    expect(tabs.selectedTab.value).toBe(state.tabs[1])
  })

  it('adds a tab open, with its name ready to type over', () => {
    const { tabs, state } = editor
    const tab = tabs.add(state.tabs[0])
    expect(names(state.tabs)).toEqual(['a', tab.name, 'b'])
    expect(tabs.openTab.value).toBe(tab)
    expect(tabs.renaming.value).toBe(tab.name)
    tabs.rename.save(tab, 'Pricing')
    expect(tab).toMatchObject({ name: tab.name, label: 'Pricing' })
    expect(tabs.renaming.value).toBe(null)
  })

  it('a rename changes the label only', () => {
    const { tabs, state } = editor
    tabs.rename.start(state.tabs[1])
    tabs.rename.save(state.tabs[1], 'Pricing')
    expect(state.tabs[1]).toEqual({ name: 'b', label: 'Pricing' })
  })

  it('removing the open tab opens the tab before it and clears the selection', () => {
    const { tabs, state, selection } = editor
    tabs.select(state.tabs[1])
    tabs.remove(state.tabs[1])
    expect(selection.value).toBe(null)
    expect(tabs.openTab.value.name).toBe('a')
    expect(tabs.hasRow.value).toBe(false)
  })

  it('reveals the tab of what gets selected elsewhere', () => {
    const { tabs, state } = editor
    tabs.reveal(state.sections[1])
    expect(tabs.openTab.value.name).toBe('b')
  })

  it('moves a field to another tab, at its end', () => {
    const { tabs, state, selection } = editor
    selection.value = { kind: 'field', fieldname: 'status' }
    tabs.moveField('status', state.tabs[1])
    expect(state.sections[1].columns[0].fields).toEqual(['website', 'status'])
    expect(selection.value).toBe(null)
    expect(tabs.openTab.value.name).toBe('a')
  })

  it('moves a section to another tab, at its end', () => {
    const { tabs, state } = editor
    tabs.moveSection(state.sections[0], state.tabs[1])
    expect(names(tabs.siblingsOf(state.sections[0]))).toEqual(['two', 'one'])
    expect(tabs.shown.value).toEqual([])
  })
})

describe('the tab menu', () => {
  const labels = (menu) =>
    menu.flatMap((group) =>
      group.options.map((item) => [item.label, Boolean(item.disabled)]),
    )

  beforeEach(() => confirm.mockClear())

  it('has the moves first, off at the row’s ends, then Rename, Add tab after, Remove tab', () => {
    const editor = makeEditor(
      [
        { name: 'a', label: 'Overview' },
        { name: 'b', label: 'More' },
      ],
      [],
    )
    const menus = useTabMenus(editor, {
      partLabel: 'Details',
      doctypeLabel: 'Deal',
    })
    expect(labels(menus.tabMenu(editor.state.tabs[0]))).toEqual([
      ['Move left', true],
      ['Move right', false],
      ['Rename', false],
      ['Add tab after', false],
      ['Remove tab', false],
    ])
    const [move] = menus.tabMenu(editor.state.tabs[0])
    move.options[1].onClick()
    expect(names(editor.state.tabs)).toEqual(['b', 'a'])
  })

  it('cannot remove the last tab', () => {
    const editor = makeEditor([{ name: 'a', label: '' }], [])
    const menus = useTabMenus(editor, {
      partLabel: 'Details',
      doctypeLabel: 'Deal',
    })
    const remove = menus.tabMenu(editor.state.tabs[0])[1].options[2]
    expect(remove.disabled).toBe(true)
  })

  it('removes an empty tab at once', () => {
    const editor = makeEditor(
      [
        { name: 'a', label: 'Overview' },
        { name: 'b', label: 'More' },
      ],
      [section('one', 'a', 'status')],
    )
    useTabMenus(editor, {
      partLabel: 'Details',
      doctypeLabel: 'Deal',
    }).removeTab(editor.state.tabs[1])
    expect(confirm).not.toHaveBeenCalled()
    expect(names(editor.state.tabs)).toEqual(['a'])
  })

  it('asks before removing a tab with sections, and says what leaves the layout', () => {
    const editor = makeEditor(
      [
        { name: 'a', label: 'Overview' },
        { name: 'b', label: 'Commercials' },
      ],
      [
        section('one', 'a'),
        section('two', 'b', 'value', 'probability', 'currency'),
      ],
    )
    useTabMenus(editor, {
      partLabel: 'Details',
      doctypeLabel: 'Deal',
    }).removeTab(editor.state.tabs[1])
    const asked = confirm.mock.calls[0][0]
    expect(asked.title).toBe('Remove Commercials?')
    expect(asked.message).toBe(
      'Its 1 section and 3 fields leave the Details layout. The fields stay on the Deal.',
    )
    expect(asked.confirmLabel).toBe('Remove tab')
    expect(asked.theme).toBe('red')
    expect(names(editor.state.tabs)).toEqual(['a', 'b'])
    asked.onConfirm()
    expect(names(editor.state.tabs)).toEqual(['a'])
    expect(names(editor.state.sections)).toEqual(['one'])
  })

  it('offers Move to tab in a section’s menu only with another tab', () => {
    const editor = makeEditor(
      [
        { name: 'a', label: 'Overview' },
        { name: 'b', label: 'More' },
      ],
      [section('one', 'a')],
    )
    const item = moveToTabItem(editor, editor.state.sections[0])
    expect(item.submenu.map((option) => option.label)).toEqual(['More'])
    item.submenu[0].onClick()
    expect(editor.state.sections[0].tab).toBe('b')

    const single = makeEditor([{ name: 'a', label: '' }], [section('one', 'a')])
    expect(moveToTabItem(single, single.state.sections[0])).toBe(null)
  })
})
