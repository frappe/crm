import {
  canExportGroups,
  getAggregateLabel,
  getAggregateMenu,
  getBreakdownOption,
  getGroupFilters,
  getGroupSummaryExportParams,
  getGroupSummaryText,
  getGroupSummaryTitle,
  getPhoneColumnWidths,
} from '@/utils/groupSummary'

describe('Breakdown row filters', () => {
  it('narrows the list to the clicked group', () => {
    expect(getGroupFilters(['status'], { status: 'Won', _agg_0: 3 })).toEqual({
      status: 'Won',
    })
  })

  it('takes every grouped field', () => {
    const row = { status: 'Open', source: 'Website' }
    expect(getGroupFilters(['status', 'source'], row)).toEqual({
      status: 'Open',
      source: 'Website',
    })
  })

  it('matches the empty group as not set', () => {
    expect(getGroupFilters(['industry'], { industry: null })).toEqual({
      industry: ['is', 'not set'],
    })
    expect(getGroupFilters(['industry'], { industry: '' })).toEqual({
      industry: ['is', 'not set'],
    })
  })

  it('keeps a 0 of a check or number field', () => {
    expect(getGroupFilters(['converted'], { converted: 0 })).toEqual({
      converted: 0,
    })
  })

  it('matches one assignee or tag inside the stored list', () => {
    expect(
      getGroupFilters(['_assign'], { _assign: 'jane@example.com' }),
    ).toEqual({
      _assign: ['like', '%jane@example.com%'],
    })
    expect(getGroupFilters(['_user_tags'], { _user_tags: 'vip' })).toEqual({
      _user_tags: ['like', '%vip%'],
    })
  })
})

describe('Breakdown dialog title', () => {
  it('names the records and the grouped fields', () => {
    expect(getGroupSummaryTitle('Deals', ['Status'])).toBe('Deals by Status')
    expect(getGroupSummaryTitle('Leads', ['Status', 'Source'])).toBe(
      'Leads by Status, Source',
    )
  })

  it('is Breakdown before a field is picked', () => {
    expect(getGroupSummaryTitle('Deals', [])).toBe('Breakdown')
    expect(getGroupSummaryTitle('Deals')).toBe('Breakdown')
  })
})

describe('Breakdown menu item', () => {
  it('opens the dialog from a chart icon item', () => {
    const open = vi.fn()
    const option = getBreakdownOption(open)
    expect(option).toMatchObject({
      label: 'Breakdown',
      icon: 'lucide-chart-bar',
    })
    option.onClick()
    expect(open).toHaveBeenCalled()
  })
})

describe('Breakdown phone summary', () => {
  it('names the grouped fields, then the values', () => {
    expect(
      getGroupSummaryText(['Status'], ['Count', 'Sum of Deal Value']),
    ).toBe('Status · Count, Sum of Deal Value')
    expect(getGroupSummaryText(['Status', 'Source'], ['Count'])).toBe(
      'Status, Source · Count',
    )
  })

  it('leaves out an empty part', () => {
    expect(getGroupSummaryText(['Status'], [])).toBe('Status')
  })
})

describe('Breakdown phone columns', () => {
  it('gives values a fixed width and the grouped field the rest', () => {
    const widths = getPhoneColumnWidths({
      fields: ['status'],
      aggregates: [
        { function: 'count' },
        { function: 'sum', fieldname: 'deal_value' },
      ],
    })
    expect(widths).toEqual({
      'count:': '4rem',
      'sum:deal_value': '8rem',
      status: 'max(5rem, calc((100cqw - 14.5rem) / 1))',
    })
  })

  it('splits the rest between grouped fields', () => {
    const widths = getPhoneColumnWidths({
      fields: ['status', 'source'],
      aggregates: [{ function: 'count' }],
    })
    expect(widths.status).toBe('max(5rem, calc((100cqw - 6.5rem) / 2))')
    expect(widths.source).toBe(widths.status)
  })
})

describe('Breakdown Show menu', () => {
  const functions = [
    { value: 'count', label: 'Count' },
    {
      value: 'sum',
      label: 'Sum',
      fields: [
        { fieldname: 'lead_score', label: 'Lead Score' },
        { fieldname: 'deal_value', label: 'Deal Value' },
      ],
    },
    { value: 'avg', label: 'Average', fields: [] },
  ]
  const labels = (menu) =>
    menu.map((item) =>
      item.submenu
        ? { [item.label]: item.submenu.map((sub) => sub.label) }
        : item.label,
    )

  it('lists Count, then each function with its fields', () => {
    const menu = getAggregateMenu(functions, { onPick: vi.fn() })
    expect(labels(menu)).toEqual([
      'Count',
      { Sum: ['Deal Value', 'Lead Score'] },
    ])
  })

  it('leaves out a function with no fields', () => {
    const menu = getAggregateMenu(functions, { onPick: vi.fn() })
    expect(menu.map((item) => item.label)).not.toContain('Average')
  })

  it('leaves out what other rows show, and a function left with nothing', () => {
    const menu = getAggregateMenu(functions, {
      taken: ['count', 'sum:deal_value', 'sum:lead_score'],
      onPick: vi.fn(),
    })
    expect(menu).toEqual([])
  })

  it("keeps and marks the row's own pick", () => {
    const menu = getAggregateMenu(functions, {
      current: 'sum:deal_value',
      taken: ['count'],
      onPick: vi.fn(),
    })
    expect(labels(menu)).toEqual([{ Sum: ['Deal Value', 'Lead Score'] }])
    expect(menu[0].submenu.map((item) => item.selected)).toEqual([true, false])
  })

  it('picks a field by its key', () => {
    const onPick = vi.fn()
    const menu = getAggregateMenu(functions, { onPick })
    menu[0].onClick()
    menu[1].submenu[1].onClick()
    expect(onPick.mock.calls).toEqual([['count'], ['sum:lead_score']])
  })

  it("names a pick as the table's column", () => {
    expect(getAggregateLabel(functions, 'count')).toBe('Count')
    expect(getAggregateLabel(functions, 'sum:lead_score')).toBe(
      'Sum of Lead Score',
    )
  })
})

describe('Breakdown export', () => {
  const settings = {
    fields: ['status'],
    aggregates: [
      { function: 'count' },
      { function: 'sum', fieldname: 'deal_value' },
    ],
  }
  const exported = (options) =>
    getGroupSummaryExportParams({
      doctype: 'CRM Deal',
      title: 'Deals by Status',
      settings,
      filters: {},
      fileType: 'Excel',
      ...options,
    })

  it("asks the report export for the table's groups and values", () => {
    expect(exported()).toEqual({
      file_format_type: 'Excel',
      title: 'Deals by Status',
      doctype: 'CRM Deal',
      fields: JSON.stringify([
        'status',
        { COUNT: 'name', as: '_aggregate_0' },
        { SUM: 'deal_value', as: '_aggregate_1' },
      ]),
      filters: '{}',
      group_by: 'status',
      order_by: '_aggregate_0 desc, status asc',
      view: 'Report',
    })
  })

  it('sends no page length, so every group comes back', () => {
    expect(exported()).not.toHaveProperty('page_length')
  })

  it("keeps the list's filters and the chosen file type", () => {
    const filters = { status: 'Won', _assign: ['like', '%a@b.c%'] }
    const params = exported({ filters, fileType: 'CSV' })
    expect(JSON.parse(params.filters)).toEqual(filters)
    expect(params.file_format_type).toBe('CSV')
  })

  it('adds the Total row when the table shows it', () => {
    expect(exported()).not.toHaveProperty('add_totals_row')
    const totals = { ...settings, showTotals: true }
    expect(exported({ settings: totals }).add_totals_row).toBe(1)
  })

  it('leaves the Total row out with an average, which it cannot total', () => {
    const aggregates = [{ function: 'avg', fieldname: 'deal_value' }]
    const averaged = { ...settings, aggregates, showTotals: true }
    expect(exported({ settings: averaged })).not.toHaveProperty(
      'add_totals_row',
    )
  })

  it('names the file by the doctype without a title', () => {
    expect(exported({ title: '' }).title).toBe('CRM Deal')
  })

  it('exports only a grouping a report can rebuild', () => {
    expect(canExportGroups(settings)).toBe(true)
    expect(canExportGroups(null)).toBe(false)
    expect(canExportGroups({ fields: [], aggregates: [] })).toBe(false)
    expect(canExportGroups({ fields: ['_assign'], aggregates: [] })).toBe(false)
  })
})
