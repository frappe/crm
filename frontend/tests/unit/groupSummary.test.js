import {
  getBreakdownOption,
  getGroupFilters,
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
