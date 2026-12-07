import {
  getAddValueMenu,
  getGroupMenu,
  getValueMenu,
} from '@/utils/summaryMenus'
import {
  formatSummaryValue,
  getBarWidth,
  getGroupChipTitle,
  getGroupFields,
  getGroupFilters,
  getGroupQuery,
  getNextOrder,
  getOrderLabel,
  getOrderOptions,
  getSentence,
  getShare,
  getSummaryParams,
  getValueHeader,
  getValueWidthKey,
  withColumnWidth,
  withGroupBy,
  withoutValue,
  withValue,
} from '@/utils/summaryView'

const FIELDS = [
  {
    fieldname: 'status',
    label: 'Status',
    fieldtype: 'Link',
    options: 'CRM Deal Status',
  },
  { fieldname: 'stage', label: 'Stage', fieldtype: 'Select', options: 'A\nB' },
  {
    fieldname: 'organization',
    label: 'Organization',
    fieldtype: 'Link',
    options: 'CRM Organization',
  },
  { fieldname: 'naming_series', label: 'Series', fieldtype: 'Select' },
  { fieldname: 'close_date', label: 'Close date', fieldtype: 'Date' },
  { fieldname: 'deal_value', label: 'Deal value', fieldtype: 'Currency' },
  { fieldname: 'probability', label: 'Probability', fieldtype: 'Percent' },
  { fieldname: 'notes', label: 'Notes', fieldtype: 'Text' },
  { fieldname: 'secret', label: 'Secret', fieldtype: 'Int', hidden: 1 },
]
const SUM = { function: 'sum', fieldname: 'deal_value' }
const SETUP = {
  group_by: [{ fieldname: 'status', date_unit: null }],
  values: [SUM],
  order: null,
}

describe('summary setup', () => {
  it('asks the server for its defaults until it has a setup', () => {
    expect(getSummaryParams(null)).toEqual({})
    expect(getSummaryParams(SETUP)).toEqual({
      group_by: 'status',
      date_unit: null,
      values: [SUM],
      order: '',
    })
  })

  it('adds a value once, and at most four', () => {
    expect(withValue(SETUP, SUM)).toBe(SETUP)
    let setup = SETUP
    for (const fn of ['avg', 'min', 'max', 'sum']) {
      setup = withValue(setup, { function: fn, fieldname: 'probability' })
    }
    expect(setup.values).toHaveLength(4)
  })

  it('moves an order on a later value when an earlier one is removed', () => {
    const setup = {
      ...SETUP,
      values: [SUM, { function: 'max', fieldname: 'probability' }],
      order: 'value_1 desc',
    }
    expect(withoutValue(setup, 0).order).toBe('value_0 desc')
    expect(withoutValue(setup, 1).order).toBeNull()
  })

  it('starts another field in its own order, but keeps it for a new unit', () => {
    const sorted = { ...SETUP, order: 'count desc' }
    expect(withGroupBy(sorted, 'stage').order).toBeNull()
    const byMonth = withGroupBy(sorted, 'close_date', 'month')
    expect(
      withGroupBy({ ...byMonth, order: 'label asc' }, 'close_date', 'week'),
    ).toMatchObject({
      group_by: [{ fieldname: 'close_date', date_unit: 'week' }],
      order: 'label asc',
    })
  })

  it('sorts a clicked header: labels A to Z and numbers largest first, then flips', () => {
    expect(getNextOrder(null, 'label')).toBe('label asc')
    expect(getNextOrder(null, 'count')).toBe('count desc')
    expect(getNextOrder('count desc', 'count')).toBe('count asc')
  })

  it('names each order', () => {
    const context = {
      groupField: FIELDS[1],
      values: [{ label: 'Sum of Deal value' }],
      plural: 'deals',
    }
    expect(getOrderLabel(null, context)).toBe('Stage order')
    expect(getOrderLabel('count asc', context)).toBe('Fewest deals first')
    expect(getOrderLabel('value_0 desc', context)).toBe(
      'Highest Sum of Deal value first',
    )
    const byDate = { ...context, groupField: FIELDS[4] }
    expect(getOrderLabel(null, byDate)).toBe('Date order')
    expect(getOrderLabel('label desc', byDate)).toBe('Newest first')
  })

  it('offers one most-first order for a field with no order of its own', () => {
    const context = { groupField: FIELDS[2], values: [], plural: 'deals' }
    const labels = getOrderOptions(null, context).map((o) => o.label)
    expect(labels.filter((l) => l === 'Most deals first')).toHaveLength(1)
    expect(getOrderOptions('count desc', context)[0]).toMatchObject({
      value: 'count desc',
      selected: true,
    })
  })

  it('groups by Select, Link and date fields, dates last, never the series', () => {
    const names = getGroupFields(FIELDS).map((f) => f.fieldname)
    expect(names).toEqual([
      'status',
      'stage',
      'organization',
      'owner',
      'close_date',
      'creation',
    ])
  })

  it('says the setup in one line', () => {
    const byMonth = withGroupBy(SETUP, 'close_date', 'month')
    expect(getSentence(byMonth, FIELDS)).toBe(
      'Count and Sum of Deal value by Close date (month)',
    )
  })

  it('keeps a dragged width, and drops it on reset', () => {
    const key = getValueWidthKey(SUM)
    const setup = withColumnWidth(SETUP, key, '240px')
    expect(setup.widths).toEqual({ 'sum:deal_value': '240px' })
    expect(getSummaryParams(setup)).toEqual(getSummaryParams(SETUP))
    expect(withColumnWidth(setup, key, undefined).widths).toEqual({})
    expect(SETUP.widths).toBeUndefined()
  })
})

describe('summary values', () => {
  beforeEach(() => {
    window.sysdefaults = { currency: 'INR', number_format: '#,##,###.##' }
  })

  it('names the base currency only for converted values', () => {
    const converted = { ...SUM, fieldtype: 'Currency', currency: 'INR' }
    expect(getValueHeader({ ...converted, is_converted: true }, FIELDS)).toBe(
      'Deal value (INR)',
    )
    expect(getValueHeader({ ...converted, is_converted: false }, FIELDS)).toBe(
      'Deal value',
    )
    expect(formatSummaryValue(2093500, converted)).toBe('20,93,500')
    expect(formatSummaryValue(null, converted)).toBe('—')
  })

  it("draws each group's share and bar against the total and the largest", () => {
    expect(getShare(23, 85)).toBe('27.1%')
    expect(getShare(85, 85)).toBe('100%')
    expect(getShare(1, 0)).toBe('')
    expect(getBarWidth(9, 18)).toBe(50)
    expect(getBarWidth(-4, 18)).toBe(0)
  })
})

describe('summary group links', () => {
  const won = { value: 'Won', label: 'Won', filter: 'Won', is_not_set: false }
  const notSet = { value: null, filter: ['is', 'not set'], is_not_set: true }
  const filters = { deal_owner: 'ann@example.com' }

  it("opens a group with the summary's filters and the group's", () => {
    const field = { fieldname: 'status' }
    expect(getGroupFilters(filters, field, won)).toEqual({
      deal_owner: 'ann@example.com',
      status: 'Won',
    })
    expect(getGroupFilters({}, field, notSet)).toEqual({
      status: ['is', 'not set'],
    })
  })

  it('puts them in the URL the way each list page reads them', () => {
    const groupFilters = { status: ['is', 'not set'] }
    expect(getGroupQuery(groupFilters, true)).toEqual({
      status: '["is","not set"]',
    })
    expect(getGroupQuery(groupFilters, false, 'Status: Not set')).toEqual({
      filters: '{"status":["is","not set"]}',
      filtered_by: 'Status: Not set',
    })
    expect(getGroupChipTitle('Status', 'Won', 2)).toBe(
      'Status: Won and 2 more filters',
    )
  })
})

describe('summary menus', () => {
  it('adds a value by function, then field, leaving out the shown ones', () => {
    const add = vi.fn()
    const menu = getAddValueMenu(FIELDS, SETUP, add)
    expect(menu.map((o) => o.label)).toEqual(['Sum', 'Average', 'Min', 'Max'])
    expect(menu[0].submenu.map((o) => o.label)).toEqual(['Probability'])
    menu[1].submenu[0].onClick()
    expect(add).toHaveBeenCalledWith({
      function: 'avg',
      fieldname: 'deal_value',
    })
    const full = { ...SETUP, values: Array(4).fill(SUM) }
    expect(getAddValueMenu(FIELDS, full, add)).toEqual([])
  })

  it("changes a value's function or field, or removes it", () => {
    const change = vi.fn()
    const remove = vi.fn()
    const [functions, field, removal] = getValueMenu(FIELDS, SUM, {
      change,
      remove,
    })
    expect(functions.options.find((o) => o.selected).label).toBe(
      'Sum of Deal value',
    )
    functions.options[3].onClick()
    expect(change).toHaveBeenCalledWith({ ...SUM, function: 'max' })
    field.options[0].submenu[1].onClick()
    expect(change).toHaveBeenLastCalledWith({
      ...SUM,
      fieldname: 'probability',
    })
    removal.options[0].onClick()
    expect(remove).toHaveBeenCalled()
  })

  it('opens a date field on its units, Month by default', () => {
    const set = vi.fn()
    const [fields, dates] = getGroupMenu(FIELDS, SETUP.group_by[0], set)
    expect(fields.options.find((o) => o.selected).label).toBe('Status')
    const closeDate = dates.options[0]
    expect(closeDate.submenu.find((o) => o.selected).label).toBe('Month')
    closeDate.submenu[1].onClick()
    expect(set).toHaveBeenCalledWith('close_date', 'week')
  })
})
