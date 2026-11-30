import {
  ROW_ACTIONS_FIELD,
  addRowActionsColumn,
  formatCell,
  getColumnOverride,
  getRowActionOptions,
  mergePanelSections,
  orderTabs,
  toLinkedListTab,
} from '@/utils/pageExtensions'

const Panel = { name: 'Panel' }

describe('orderTabs', () => {
  const tabs = [
    { value: 'activity', name: 'Activity' },
    { value: 'emails', name: 'Emails' },
    { value: 'details', name: 'Details' },
    { value: 'deals', name: 'Deals' },
  ]

  it('moves the named tabs to the front, in order', () => {
    const order = orderTabs(tabs, ['Deals', 'details']).map((t) => t.value)
    expect(order).toEqual(['deals', 'details', 'activity', 'emails'])
  })

  it('skips unknown names and keeps the rest', () => {
    const order = orderTabs(tabs, ['nope', 'emails']).map((t) => t.value)
    expect(order).toEqual(['emails', 'activity', 'details', 'deals'])
  })

  it('keeps the order with none given', () => {
    expect(orderTabs(tabs)).toEqual(tabs)
  })
})

describe('toLinkedListTab', () => {
  it('gives a linkedList tab the list component and its props', () => {
    const tab = toLinkedListTab(
      {
        name: 'Deals',
        linkedList: { doctype: 'CRM Deal', fieldname: 'organization' },
      },
      Panel,
      'Acme',
    )
    expect(tab.label).toBe('Deals')
    expect(tab.component).toBe(Panel)
    expect(tab.props).toEqual({
      doctype: 'CRM Deal',
      fieldname: 'organization',
      value: 'Acme',
    })
  })

  it('leaves any other tab as it is', () => {
    const tab = { name: 'Notes', component: Panel }
    expect(toLinkedListTab(tab, Panel, 'Acme')).toBe(tab)
  })
})

describe('mergePanelSections', () => {
  const sections = [
    { name: 'details', label: 'Details' },
    { name: 'contact', label: 'Contact' },
  ]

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
    expect(
      addRowActionsColumn(columns, [{ label: 'Copy' }]).at(-1).fieldname,
    ).toBe(ROW_ACTIONS_FIELD)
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
