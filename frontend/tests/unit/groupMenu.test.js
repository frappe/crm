import { getGroupFilter, getGroupMenu } from '@/utils/groupMenu'

const noop = () => {}
const actions = {
  toggleSelection: noop,
  create: noop,
  filter: noop,
  toggleCollapse: noop,
  collapseOthers: noop,
  expandAll: noop,
}
const open = { group: 'Open', value: 'Open', rows: [{}, {}, {}] }

function labels(menu) {
  return menu.map((section) => section.options.map((option) => option.label))
}

function menu(overrides = {}) {
  return getGroupMenu({
    group: open,
    selected: 0,
    collapsed: false,
    doctype: 'Contact',
    canCreate: true,
    actions,
    ...overrides,
  })
}

describe('group menu', () => {
  it('selects the shown rows, creates, filters and folds', () => {
    expect(labels(menu())).toEqual([
      ['Select 3', 'New Contact'],
      ['Show only Open', 'Hide Open'],
      ['Collapse', 'Collapse others', 'Expand all'],
    ])
  })

  it('deselects once every row is selected, and expands a folded group', () => {
    const [selection, , fold] = labels(menu({ selected: 3, collapsed: true }))
    expect(selection[0]).toBe('Deselect 3')
    expect(fold[0]).toBe('Expand')
  })

  it('has no New without create permission', () => {
    expect(labels(menu({ canCreate: false }))[0]).toEqual(['Select 3'])
  })

  it('names the empty group Empty', () => {
    const empty = { group: ' ', value: '', rows: [{}] }
    expect(labels(menu({ group: empty }))[1]).toEqual([
      'Show only Empty',
      'Hide Empty',
    ])
  })
})

describe('group filter', () => {
  it('keeps or drops a value', () => {
    expect(getGroupFilter('Open', true)).toBe('Open')
    expect(getGroupFilter('Open', false)).toEqual(['!=', 'Open'])
  })

  it('keeps or drops the empty group by whether the field is set', () => {
    expect(getGroupFilter('', true)).toEqual(['is', 'not set'])
    expect(getGroupFilter('', false)).toEqual(['is', 'set'])
  })
})
