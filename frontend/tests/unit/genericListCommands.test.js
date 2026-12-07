import { genericListCommands } from '@/components/CommandPalette/genericListCommands'

const STATUS = {
  fieldname: 'status',
  label: 'Status',
  fieldtype: 'Select',
  options: 'Open\nClosed',
}

function context(overrides = {}) {
  return {
    group: 'Contacts',
    doctype: 'Contact',
    noun: 'Contact',
    plural: 'Contacts',
    create: vi.fn(),
    headerActions: [],
    openInDesk: null,
    viewGroups: [
      {
        group: 'Standard Views',
        options: [
          { label: 'List', selected: true, onClick: vi.fn() },
          { label: 'Kanban', onClick: vi.fn() },
        ],
      },
    ],
    viewActions: [],
    currentView: 'List',
    unsaved: null,
    filters: {
      getQuick: () => [STATUS],
      loadOthers: async () => [
        STATUS,
        { fieldname: 'city', label: 'City', fieldtype: 'Data' },
        {
          fieldname: 'source',
          label: 'Source',
          fieldtype: 'Select',
          options: 'Web',
        },
      ],
      getValue: () => 'Open',
      apply: vi.fn(),
      isFiltered: () => true,
      clear: vi.fn(),
    },
    flatFilterOptions: {},
    sort: {
      options: [
        { label: 'Created On', fieldname: 'creation' },
        { label: 'Name', fieldname: 'name' },
      ],
      current: [{ fieldname: 'creation', direction: 'desc' }],
      set: vi.fn(),
    },
    split: null,
    controls: [],
    openControl: vi.fn(),
    moreOptions: [],
    refresh: vi.fn(),
    selection: { count: 0, actions: [] },
    ...overrides,
  }
}

const titles = (commands) => commands.map((command) => command.title)
const find = (commands, title) => commands.find((c) => c.title === title)

describe('genericListCommands', () => {
  it('offers the toolbar in a group named after the list', () => {
    const commands = genericListCommands(context())
    expect(titles(commands)).toEqual(
      expect.arrayContaining([
        'New Contact',
        'Switch view',
        'Filter list',
        'Sort by',
        'Refresh list',
      ]),
    )
    expect(new Set(commands.map((c) => c.group))).toEqual(new Set(['Contacts']))
  })

  it('puts the bulk bar\'s actions first, in an "N selected" group', () => {
    const edit = vi.fn()
    const selection = {
      count: 3,
      actions: [
        { key: 'edit', label: 'Edit', onClick: edit },
        { key: 'assign', label: 'Assign To', onClick: vi.fn() },
        { key: 'script', label: 'Send survey', onClick: vi.fn() },
        { key: 'delete', label: 'Delete', onClick: vi.fn() },
      ],
    }
    const commands = genericListCommands(context({ selection }))
    expect(commands.slice(0, 4).map((c) => [c.group, c.title])).toEqual([
      ['3 selected', 'Edit 3 contacts'],
      ['3 selected', 'Assign 3 contacts'],
      ['3 selected', 'Send survey'],
      ['3 selected', 'Delete 3 contacts'],
    ])
    commands[0].perform()
    expect(edit).toHaveBeenCalled()
    const one = genericListCommands(
      context({ selection: { count: 1, actions: selection.actions } }),
    )
    expect(one[0].title).toBe('Edit 1 contact')
  })

  it('switches view, the open one ticked', async () => {
    const commands = genericListCommands(context())
    const views = await find(commands, 'Switch view').children()
    expect(views.map((v) => [v.title, v.checked])).toEqual([
      ['List', true],
      ['Kanban', undefined],
    ])
  })

  it('filters by a quick filter or another field, and clears them', async () => {
    const ctx = context()
    const steps = await find(genericListCommands(ctx), 'Filter list').children()
    expect(steps.map((s) => [s.title, s.group])).toEqual([
      ['Clear all filters', undefined],
      ['Status', 'Quick filters'],
      ['Source', 'All fields'],
    ])
    const values = await steps[1].children()
    expect(values.map((v) => [v.title, v.checked])).toEqual([
      ['Open', true],
      ['Closed', false],
    ])
    values[1].perform()
    expect(ctx.filters.apply).toHaveBeenCalledWith(STATUS, 'Closed')
  })

  it('applies a quick filter value in one Enter once typed', () => {
    const flatFilterOptions = { status: [{ label: 'Closed', value: 'Closed' }] }
    const row = find(
      genericListCommands(context({ flatFilterOptions })),
      'Status: Closed',
    )
    expect(row.hideWhenEmpty).toBe(true)
  })

  it('sorts by a field, keeping the direction, and reverses it', async () => {
    const ctx = context()
    const commands = genericListCommands(ctx)
    const [, name] = await find(commands, 'Sort by').children()
    name.perform()
    expect(ctx.sort.set).toHaveBeenCalledWith([
      { fieldname: 'name', direction: 'desc' },
    ])
    find(commands, 'Reverse sort order').perform()
    expect(ctx.sort.set).toHaveBeenLastCalledWith([
      { fieldname: 'creation', direction: 'asc' },
    ])
  })

  it('saves or discards a view only while it has unsaved changes', () => {
    expect(titles(genericListCommands(context()))).not.toContain('Save view')
    const unsaved = {
      canSave: true,
      save: vi.fn(),
      saveAsNew: vi.fn(),
      discard: vi.fn(),
    }
    const commands = genericListCommands(context({ unsaved }))
    expect(find(commands, 'Save view').subtitle).toBe('Unsaved changes')
    find(commands, 'Discard view changes').perform()
    expect(unsaved.discard).toHaveBeenCalled()
  })

  it("lists the open view's actions in a second step", async () => {
    const pin = vi.fn()
    const viewActions = [
      { group: 'Actions', options: [{ label: 'Pin View', onClick: pin }] },
    ]
    const step = find(
      genericListCommands(context({ viewActions })),
      'View actions',
    )
    const [pinRow] = await step.children()
    pinRow.perform()
    expect(pin).toHaveBeenCalled()
  })

  it("opens the toolbar's popovers, splits the view, and runs its ⋯ items", async () => {
    const split = {
      title: 'Group by',
      options: [{ fieldname: 'status', label: 'Status' }],
      current: 'status',
      set: vi.fn(),
    }
    const exportList = vi.fn()
    const ctx = context({
      split,
      controls: [['columns', 'Edit columns', 'columns-3']],
      moreOptions: [{ label: 'Export', icon: 'x', onClick: exportList }],
    })
    const commands = genericListCommands(ctx)
    find(commands, 'Edit columns').perform()
    expect(ctx.openControl).toHaveBeenCalledWith('columns')
    const [status] = await find(commands, 'Group by').children()
    expect(status.checked).toBe(true)
    find(commands, 'Export').perform()
    expect(exportList).toHaveBeenCalled()
  })

  it("offers a summary's Add a value, Group by and Sort by in place of the list's sort", async () => {
    const add = vi.fn()
    const week = vi.fn()
    const summary = {
      addValue: [
        { label: 'Sum', submenu: [{ label: 'Deal value', onClick: add }] },
      ],
      groupBy: [
        {
          group: 'Fields',
          options: [{ label: 'Status', selected: true, onClick: vi.fn() }],
        },
        {
          group: 'Dates',
          options: [
            {
              label: 'Close date',
              submenu: [{ label: 'Week', onClick: week }],
            },
          ],
        },
      ],
      groupLabel: 'Status',
      orders: [{ label: 'Status order', selected: true, onClick: vi.fn() }],
      orderLabel: 'Status order',
    }
    const commands = genericListCommands(context({ summary, sort: null }))
    expect(find(commands, 'Group by').subtitle).toBe('Status')
    expect(find(commands, 'Sort by').subtitle).toBe('Status order')
    const [sum] = await find(commands, 'Add a value').children()
    const [deal] = await sum.children()
    deal.perform()
    expect(add).toHaveBeenCalled()
    const [status, closeDate] = await find(commands, 'Group by').children()
    expect(status.checked).toBe(true)
    const [byWeek] = await closeDate.children()
    byWeek.perform()
    expect(week).toHaveBeenCalled()
  })

  it('leaves out New without create permission', () => {
    const commands = genericListCommands(context({ create: null }))
    expect(titles(commands)).not.toContain('New Contact')
  })
})
