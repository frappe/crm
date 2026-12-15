import { isReactive } from 'vue'
import {
  FILLER_FIELD,
  ROW_ACTIONS_FIELD,
  addRowActionsColumn,
  addScriptQuickActions,
  canAddExisting,
  formatCell,
  getLinkedListAction,
  getLinkedListDoctypes,
  getColumnOverride,
  getPanelLinkedListTabs,
  getHeaderActionGroups,
  getMovedActionGroups,
  getRowActionOptions,
  isPanelSectionOn,
  mergePanelSections,
  orderByName,
  runScriptQuickAction,
  splitHeaderItems,
  toLinkedListTab,
} from '@/utils/pageExtensions'

const Panel = { name: 'Panel' }

describe('orderByName', () => {
  const tabs = [
    { value: 'activity', name: 'Activity' },
    { value: 'emails', name: 'Emails' },
    { value: 'details', name: 'Details' },
    { value: 'deals', name: 'Deals' },
  ]

  it('moves the named tabs to the front, in order', () => {
    const order = orderByName(tabs, ['Deals', 'details']).map((t) => t.value)
    expect(order).toEqual(['deals', 'details', 'activity', 'emails'])
  })

  it('skips unknown names and keeps the rest', () => {
    const order = orderByName(tabs, ['nope', 'emails']).map((t) => t.value)
    expect(order).toEqual(['emails', 'activity', 'details', 'deals'])
  })

  it('keeps the order with none given', () => {
    expect(orderByName(tabs)).toEqual(tabs)
  })
})

describe('toLinkedListTab', () => {
  it('gives a linkedList tab the list component and its props', () => {
    const tab = toLinkedListTab(
      {
        name: 'Deals',
        linkedList: {
          doctype: 'CRM Deal',
          fieldname: 'organization',
          label: 'Deal',
        },
      },
      Panel,
      'Acme',
    )
    expect(tab.label).toBe('Deals')
    expect(tab.component).toBe(Panel)
    expect(tab.props).toEqual({
      doctype: 'CRM Deal',
      fieldname: 'organization',
      label: 'Deal',
      value: 'Acme',
      addExisting: false,
      icon: 'lucide-list',
      tabLabel: 'Deals',
    })
  })

  it('passes the tab icon and addExisting to the list', () => {
    const tab = toLinkedListTab(
      {
        name: 'Invoices',
        icon: 'lucide-receipt',
        linkedList: {
          doctype: 'Sales Invoice',
          fieldname: 'customer',
          addExisting: 1,
        },
      },
      Panel,
      'Acme',
    )
    expect(tab.icon).toBe('lucide-receipt')
    expect(tab.props.icon).toBe('lucide-receipt')
    expect(tab.props.addExisting).toBe(true)
  })

  it('leaves any other tab as it is', () => {
    const tab = { name: 'Notes', component: Panel }
    expect(toLinkedListTab(tab, Panel, 'Acme')).toBe(tab)
  })

  it('offers no Add existing for a link through a child table', () => {
    const linkedList = {
      doctype: 'CRM Deal',
      childDoctype: 'CRM Contacts',
      fieldname: 'contact',
      addExisting: true,
    }
    const tab = toLinkedListTab({ name: 'Deals', linkedList }, Panel, 'Jane')
    expect(tab.props.addExisting).toBe(false)
    expect(canAddExisting(linkedList)).toBe(false)
    expect(canAddExisting({ ...linkedList, childDoctype: '' })).toBe(true)
    expect(canAddExisting(null)).toBe(false)
  })
})

describe('orderByName for panel sections', () => {
  it('moves the named sections to the front by name', () => {
    const sections = [
      { name: 'connections' },
      { name: 'details_section' },
      { name: 'contacts' },
    ]
    const order = orderByName(sections, ['contacts', 'details_section'])
    expect(order.map((s) => s.name)).toEqual([
      'contacts',
      'details_section',
      'connections',
    ])
  })
})

describe('orderByName for quick actions', () => {
  it('moves the named actions to the front by key', () => {
    const actions = [{ key: 'comment' }, { key: 'attach' }, { key: 'call' }]
    const order = orderByName(actions, ['call', 'attach'])
    expect(order.map((a) => a.key)).toEqual(['call', 'attach', 'comment'])
  })
})

describe('mergePanelSections', () => {
  const sections = [
    { name: 'details', label: 'Details' },
    { name: 'contact', label: 'Contact' },
  ]

  it('drops the section of an item whose condition is not met', () => {
    const merged = mergePanelSections(sections, [
      { name: 'contact', condition: false },
      { name: 'score', component: Panel, condition: () => false },
    ])
    expect(merged.map((s) => s.name)).toEqual(['details'])
  })

  it('keeps a hidden section, not shown, with withHidden', () => {
    const merged = mergePanelSections(
      sections,
      [{ name: 'contact', condition: false }],
      { withHidden: true },
    )
    expect(merged.map((s) => [s.name, s.isShown])).toEqual([
      ['details', undefined],
      ['contact', false],
    ])
  })

  it("sets whether a section starts open from an item's collapsed", () => {
    const merged = mergePanelSections(
      [{ name: 'deal', label: 'Deal', opened: false }, ...sections],
      [
        { name: 'deal', collapsed: false },
        { name: 'contact', collapsed: true },
        { name: 'score', component: Panel, collapsed: true },
      ],
    )
    expect(merged.map((s) => [s.name, s.opened])).toEqual([
      ['deal', true],
      ['details', undefined],
      ['contact', false],
      ['score', false],
    ])
  })

  it('draws a linkedList item with the linked list component', () => {
    const linkedList = {
      doctype: 'Contact',
      fieldname: 'company_name',
      label: 'Contact',
      addExisting: true,
    }
    const [, , section] = mergePanelSections(
      sections,
      [{ name: 'contacts', label: 'Contacts', linkedList }],
      { linkedListComponent: Panel, docname: 'Acme' },
    )
    expect(section.component).toBe(Panel)
    expect(section.props).toEqual({ ...linkedList, value: 'Acme' })
  })

  it('passes a child table link to its section, with no Add existing', () => {
    const linkedList = {
      doctype: 'CRM Deal',
      childDoctype: 'CRM Contacts',
      fieldname: 'contact',
      addExisting: true,
    }
    const [, , section] = mergePanelSections(
      sections,
      [{ name: 'deals', linkedList }],
      { linkedListComponent: Panel, docname: 'Jane' },
    )
    expect(section.props).toMatchObject({
      childDoctype: 'CRM Contacts',
      addExisting: false,
      value: 'Jane',
    })
  })

  it('drops the section of an item that is not shown, keeps it when shown', () => {
    const merged = mergePanelSections(sections, [
      { name: 'details', shown: false },
      { name: 'contact', shown: true },
    ])
    expect(merged).toEqual([sections[1]])
  })

  it('keeps a layout section whose condition is met, with no warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const merged = mergePanelSections(sections, [
      { name: 'contact', condition: true },
    ])
    expect(merged).toEqual(sections)
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('skips an item with neither a component nor a linkedList', () => {
    const merged = mergePanelSections(sections, [{ name: 'score' }])
    expect(merged.map((s) => s.name)).toEqual(['details', 'contact'])
  })

  it('replaces a layout section in place', () => {
    const merged = mergePanelSections(sections, [
      { name: 'details', component: Panel },
    ])
    expect(merged.map((s) => s.name)).toEqual(['details', 'contact'])
    expect(merged[0].component).toBe(Panel)
    expect(sections[0].component).toBeUndefined()
  })

  it('adds a new section after the layout ones', () => {
    const merged = mergePanelSections(sections, [
      { name: 'score', label: 'Score', component: Panel },
    ])
    expect(merged.map((s) => s.name)).toEqual(['details', 'contact', 'score'])
    expect(merged[2].opened).toBe(true)
  })

  it('skips an item without a name or component', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(mergePanelSections(sections, [{ name: 'x' }])).toEqual(sections)
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})

describe('list cells and row actions', () => {
  it('adds the row actions column only when there are actions', () => {
    const columns = [{ fieldname: 'title' }]
    expect(addRowActionsColumn(columns, [])).toBe(columns)
    const actions = addRowActionsColumn(columns, [{ label: 'Copy' }]).at(-1)
    expect(actions.fieldname).toBe(ROW_ACTIONS_FIELD)
    // no sort or resize on ⋯, and a fixed track: it never takes free width
    expect(actions).toMatchObject({ sortable: false, resizable: false })
    expect(actions.width).toBe('2.5rem')
  })

  it('puts a blank filler before ⋯ only when no column takes free width', () => {
    const copy = [{ label: 'Copy' }]
    const fixed = [
      { fieldname: 'a', width: '10rem' },
      { fieldname: 'b', width: '120px' },
    ]
    const fieldnames = (columns) => columns.map((c) => c.fieldname)
    expect(fieldnames(addRowActionsColumn(fixed, copy))).toEqual([
      'a',
      'b',
      FILLER_FIELD,
      ROW_ACTIONS_FIELD,
    ])
    const filler = addRowActionsColumn(fixed, copy).at(-2)
    expect(filler).toMatchObject({
      label: '',
      sortable: false,
      resizable: false,
    })
    expect(filler.width).toContain('1fr')
    // a reset column (no width) or an fr width already takes the free width
    for (const free of [{ fieldname: 'c' }, { fieldname: 'c', width: '2fr' }]) {
      expect(fieldnames(addRowActionsColumn([...fixed, free], copy))).toEqual([
        'a',
        'b',
        'c',
        ROW_ACTIONS_FIELD,
      ])
    }
  })

  it('shows a row action when its condition holds, hides it when it throws', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const onClick = vi.fn()
    const options = getRowActionOptions(
      [
        { label: 'Open', onClick },
        { label: 'Close', condition: (row) => row.open },
        {
          label: 'Broken',
          condition: () => {
            throw new Error('x')
          },
        },
      ],
      { name: 'A', open: false },
    )
    expect(options.map((o) => o.label)).toEqual(['Open'])
    options[0].onClick()
    expect(onClick).toHaveBeenCalledWith({ name: 'A', open: false })
    error.mockRestore()
  })

  it('finds a column override by fieldname, only with format or component', () => {
    const columns = [
      { fieldname: 'website', format: (value) => value },
      { fieldname: 'name' },
    ]
    expect(getColumnOverride(columns, 'website')).toBe(columns[0])
    expect(getColumnOverride(columns, 'name')).toBeNull()
    expect(getColumnOverride(columns, 'other')).toBeNull()
  })

  it('formats a cell, and shows the raw value when format throws', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const row = { website: 'https://acme.com/about' }
    const host = { fieldname: 'website', format: (v) => new URL(v).host }
    expect(formatCell(host, row)).toBe('acme.com')
    const broken = {
      fieldname: 'website',
      format: () => {
        throw new Error('x')
      },
    }
    expect(formatCell(broken, row)).toBe(row.website)
    error.mockRestore()
  })
})

describe('getHeaderActionGroups', () => {
  const labels = (groups) =>
    groups.map((group) => [
      group.group,
      group.hideLabel,
      group.options.map((option) => option.label),
    ])

  it('puts plain actions first, then each heading with its items', () => {
    const groups = getHeaderActionGroups([
      { label: 'Send quote' },
      { group: 'Billing', hideLabel: true, items: [{ label: 'Mark paid' }] },
      { label: 'Share', items: [{ label: 'By email' }] },
      { group: 'PDF', buttonLabel: 'Export', items: [{ label: 'Invoice' }] },
      { group: 'CSV', buttonLabel: 'Export', items: [{ label: 'Lines' }] },
      { label: 'Recalculate' },
    ])
    expect(labels(groups)).toEqual([
      ['Actions', true, ['Send quote', 'Recalculate']],
      ['Billing', true, ['Mark paid']],
      ['Share', false, ['By email']],
      ['Export', false, ['Invoice', 'Lines']],
    ])
  })

  it('puts a grouped action without items under its group', () => {
    const groups = getHeaderActionGroups([{ label: 'Archive', group: 'Admin' }])
    expect(labels(groups)).toEqual([['Admin', false, ['Archive']]])
  })

  it('runs an action with a close callback', () => {
    let closed = null
    const [group] = getHeaderActionGroups([
      { label: 'Run', onClick: (close) => (closed = typeof close) },
    ])
    group.options[0].onClick()
    expect(closed).toBe('function')
  })

  it('skips the false and null a script leaves in its lists', () => {
    const groups = getHeaderActionGroups([
      null,
      false,
      { label: 'Share', items: [false, { label: 'By email' }, null] },
    ])
    expect(labels(groups)).toEqual([['Share', false, ['By email']]])
  })

  it('has no groups without actions', () => {
    expect(getHeaderActionGroups([])).toEqual([])
  })
})

describe('getMovedActionGroups', () => {
  const actions = [
    { label: 'Send contract', icon: 'lucide-file-pen-line', disabled: true },
    { label: 'Archive deal', icon: 'lucide-archive', onClick: vi.fn() },
    { label: 'Open website', icon: 'lucide-globe', onClick: vi.fn() },
  ]
  const labels = (groups) =>
    groups.flatMap((group) => group.options.map((option) => option.label))

  it('moves the buttons past the ones that fit, in their order', () => {
    expect(labels(getMovedActionGroups(actions, 1))).toEqual([
      'Archive deal',
      'Open website',
    ])
  })

  it('moves nothing when every button fits', () => {
    expect(getMovedActionGroups(actions, actions.length)).toEqual([])
  })

  it('keeps a moved button disabled', () => {
    const [group] = getMovedActionGroups(actions, 0)
    expect(group.options.map((option) => Boolean(option.disabled))).toEqual([
      true,
      false,
      false,
    ])
  })

  it('moves every button on a phone, in one unheaded group', () => {
    const groups = getMovedActionGroups(actions, 0)
    expect(groups).toHaveLength(1)
    expect(groups[0].hideLabel).toBe(true)
    expect(labels(groups)).toEqual([
      'Send contract',
      'Archive deal',
      'Open website',
    ])
  })

  it('runs a moved button with the close callback CustomActions has', () => {
    const close = vi.fn()
    const [group] = getMovedActionGroups(actions, 2, close)
    group.options[0].onClick()
    expect(actions[2].onClick).toHaveBeenCalledWith(close)
  })
})

describe('getHeaderActionGroups (list header)', () => {
  it('puts plain actions first, then one group per action group', () => {
    const run = vi.fn()
    const groups = getHeaderActionGroups([
      { label: 'Sync', onClick: run },
      { group: 'Export', items: [{ label: 'CSV', onClick: run }] },
      {
        group: true,
        buttonLabel: 'Tools',
        options: [{ label: 'Dedupe', onClick: run }],
      },
    ])
    expect(groups.map((g) => g.group)).toEqual(['Actions', 'Export', 'Tools'])
    expect(groups[1].options[0].label).toBe('CSV')
    groups[2].options[0].onClick()
    expect(run).toHaveBeenCalledWith(expect.any(Function))
  })

  it('heads a menu by its label when it has no group, and merges one heading', () => {
    const run = vi.fn()
    const groups = getHeaderActionGroups([
      { label: 'Reports', items: [{ label: 'Weekly', onClick: run }] },
      { group: 'Reports', items: [{ label: 'Monthly', onClick: run }] },
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0].group).toBe('Reports')
    expect(groups[0].options.map((o) => o.label)).toEqual(['Weekly', 'Monthly'])
  })

  it('has no groups for no actions', () => {
    expect(getHeaderActionGroups([])).toEqual([])
  })
})

describe('splitHeaderItems', () => {
  it('draws items with a component and keeps the rest as buttons', () => {
    const Enrich = { name: 'Enrich' }
    const button = { label: 'Call', onClick: () => {} }
    const { components, buttons } = splitHeaderItems([
      { name: 'enrich', component: Enrich, props: { size: 'sm' } },
      button,
      null,
      false,
    ])

    expect(components).toHaveLength(1)
    expect(components[0]).toMatchObject({
      name: 'enrich',
      props: { size: 'sm' },
    })
    expect(isReactive(components[0].component)).toBe(false)
    expect(buttons).toEqual([button])
  })

  it('keeps a primary button apart, as itself', () => {
    const convert = {
      label: 'Convert',
      primary: true,
      get disabled() {
        return true
      },
    }
    const { primary, buttons } = splitHeaderItems([convert, { label: 'Call' }])

    expect(primary).toEqual([convert])
    expect(primary[0]).toBe(convert)
    expect(buttons.map((button) => button.label)).toEqual(['Call'])
  })
})

describe('getLinkedListAction', () => {
  it('offers New, Add existing, both, or nothing by permission', () => {
    const all = { create: true, write: true }
    expect(getLinkedListAction(all, true)).toBe('menu')
    expect(getLinkedListAction(all, false)).toBe('new')
    expect(getLinkedListAction({ write: true }, true)).toBe('link')
    expect(getLinkedListAction({ create: true }, true)).toBe('new')
    expect(getLinkedListAction({}, true)).toBeNull()
    // before the list's first response
    expect(getLinkedListAction(undefined, true)).toBeNull()
  })
})

describe('isPanelSectionOn', () => {
  it('is on unless a script turns the section off', () => {
    expect(isPanelSectionOn([], 'connections')).toBe(true)
    expect(isPanelSectionOn([{ name: 'connections' }], 'connections')).toBe(
      true,
    )
    expect(
      isPanelSectionOn(
        [{ name: 'connections', condition: false }],
        'connections',
      ),
    ).toBe(false)
    expect(
      isPanelSectionOn(
        [{ name: 'connections', condition: () => true }],
        'connections',
      ),
    ).toBe(true)
  })

  it('is off when the condition throws', () => {
    const condition = () => {
      throw new Error('boom')
    }
    expect(
      isPanelSectionOn([{ name: 'connections', condition }], 'connections'),
    ).toBe(false)
  })
})

describe('getPanelLinkedListTabs', () => {
  const contacts = {
    name: 'contacts',
    label: 'Contacts',
    linkedList: { doctype: 'Contact', fieldname: 'company_name' },
  }

  it('makes a linkedList panel section a tab named by its label', () => {
    expect(getPanelLinkedListTabs([contacts], [])).toEqual([
      { name: 'Contacts', icon: undefined, linkedList: contacts.linkedList },
    ])
  })

  it('leaves out component sections, unmet conditions and lists a tab shows', () => {
    const tabs = [{ name: 'People', linkedList: contacts.linkedList }]
    const sections = [
      { name: 'map', component: Panel },
      { ...contacts, condition: false },
    ]
    expect(getPanelLinkedListTabs(sections, [])).toEqual([])
    expect(getPanelLinkedListTabs([contacts], tabs)).toEqual([])
  })
})

describe('getLinkedListDoctypes', () => {
  it('names each doctype a linkedList tab or panel section lists, once', () => {
    const tabs = [
      { name: 'Deals', linkedList: { doctype: 'CRM Deal' } },
      { name: 'Connections', condition: false },
    ]
    const sections = [
      { name: 'contacts', linkedList: { doctype: 'Contact' } },
      { name: 'more', linkedList: { doctype: 'CRM Deal' } },
      null,
    ]
    expect(getLinkedListDoctypes(tabs, sections)).toEqual([
      'CRM Deal',
      'Contact',
    ])
    expect(getLinkedListDoctypes(null, undefined)).toEqual([])
    // a list the script turned off shows nowhere else, so Connections keeps it
    const off = [
      {
        name: 'Deals',
        linkedList: { doctype: 'CRM Deal' },
        condition: () => false,
      },
    ]
    expect(getLinkedListDoctypes(off, [])).toEqual([])
  })
})

describe('script quick actions', () => {
  const builtIn = [
    { key: 'email', label: 'Email' },
    { key: 'comment', label: 'Comment' },
    { key: 'attach', label: 'Attach' },
  ]

  it('go after Email, before Comment, while their condition holds', () => {
    const run = vi.fn()
    const actions = addScriptQuickActions(builtIn, [
      { key: 'call', label: 'Call', condition: () => true, run },
      { key: 'sms', label: 'SMS', condition: false },
      { key: 'visit', label: 'Visit' },
      {
        key: 'broken',
        condition: () => {
          throw new Error('no')
        },
      },
      null,
    ])
    expect(actions.map((action) => action.key)).toEqual([
      'email',
      'call',
      'visit',
      'comment',
      'attach',
    ])
  })

  it('go last when there is no Comment, and none leaves the list as it is', () => {
    const email = [{ key: 'email' }]
    expect(
      addScriptQuickActions(email, [{ key: 'call' }]).map((a) => a.key),
    ).toEqual(['email', 'call'])
    expect(addScriptQuickActions(builtIn, undefined)).toEqual(builtIn)
  })

  it('hide or relabel a built-in action with a patch item, and add nothing', () => {
    const actions = addScriptQuickActions(builtIn, [
      { key: 'email', patch: true, condition: false },
      { key: 'attach', patch: true, label: 'Upload', icon: 'upload' },
    ])
    expect(actions).toEqual([
      { key: 'comment', label: 'Comment' },
      {
        key: 'attach',
        label: 'Upload',
        icon: expect.any(Function),
        iconName: 'upload',
      },
    ])
  })

  it("draw a script action's icon name from the sprite", () => {
    const [, call] = addScriptQuickActions(builtIn, [
      { key: 'call', label: 'Call', icon: 'lucide-rocket' },
    ])
    expect(call).toMatchObject({
      icon: expect.any(Function),
      iconName: 'lucide-rocket',
    })
  })

  it('keep the actions that do not show with withHidden, each with isShown', () => {
    const actions = addScriptQuickActions(
      builtIn,
      [
        { key: 'email', patch: true, condition: false },
        { key: 'call', label: 'Call', condition: false },
      ],
      { withHidden: true },
    )
    expect(actions.map(({ key, isShown }) => [key, isShown])).toEqual([
      ['email', false],
      ['call', false],
      ['comment', true],
      ['attach', true],
    ])
  })

  it('show a defaultHidden action only when a patch shows it', () => {
    const actions = [
      { key: 'email', label: 'Email', defaultHidden: true },
      { key: 'comment', label: 'Comment' },
    ]
    const keys = (patches) =>
      addScriptQuickActions(actions, patches).map((action) => action.key)
    expect(keys([])).toEqual(['comment'])
    expect(keys([{ key: 'email', patch: true, label: 'Mail' }])).toEqual([
      'comment',
    ])
    expect(keys([{ key: 'email', patch: true, condition: true }])).toEqual([
      'email',
      'comment',
    ])
  })

  it("run a script action's run, and leave other keys to the page", () => {
    const run = vi.fn()
    expect(runScriptQuickAction([{ key: 'call', run }], 'call')).toBe(true)
    expect(run).toHaveBeenCalledOnce()
    expect(runScriptQuickAction([{ key: 'call', run }], 'email')).toBe(false)
    expect(runScriptQuickAction(null, 'email')).toBe(false)
  })
})
