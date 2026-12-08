import {
  formatCalculation,
  getCalculationField,
  getCalculationKeys,
  getCalculationLabel,
  getCalculationRequest,
  getHeaderMenu,
  setCalculation,
} from '@/utils/listCalculations'

const meta = {
  fields: [
    { fieldname: 'amount', fieldtype: 'Currency' },
    { fieldname: 'close_date', fieldtype: 'Date' },
    { fieldname: 'website', fieldtype: 'Data' },
    { fieldname: 'secret', fieldtype: 'Int', permlevel: 1 },
    { fieldname: 'computed', fieldtype: 'Int', is_virtual: 1 },
  ],
}

describe('list calculations', () => {
  it('offers the server keys by fieldtype', () => {
    const common = ['count', 'empty', 'filled', 'percent_filled']
    expect(getCalculationKeys('Data')).toEqual(common)
    expect(getCalculationKeys('Currency')).toEqual([
      ...common,
      'sum',
      'average',
      'min',
      'max',
    ])
    expect(getCalculationKeys('Datetime')).toEqual([
      ...common,
      'earliest',
      'latest',
    ])
  })

  it('calculates over value and standard fields only', () => {
    expect(getCalculationField('amount', meta).fieldtype).toBe('Currency')
    expect(getCalculationField('modified', meta)).toEqual({
      fieldname: 'modified',
      fieldtype: 'Datetime',
    })
    expect(getCalculationField('_assign', meta)).toBeNull()
    expect(getCalculationField('secret', meta)).toBeNull()
    expect(getCalculationField('computed', meta)).toBeNull()
  })

  it('asks only for shown columns with a key their fieldtype offers', () => {
    const saved = {
      amount: 'sum',
      website: 'sum',
      close_date: 'earliest',
      secret: 'sum',
      hidden_column: 'count',
    }
    const shown = ['amount', 'website', 'close_date', 'secret']
    expect(getCalculationRequest(saved, shown, meta)).toEqual({
      amount: 'sum',
      close_date: 'earliest',
    })
    expect(getCalculationRequest(null, shown, meta)).toEqual({})
  })

  it('sets and drops one column', () => {
    expect(setCalculation(null, 'amount', 'sum')).toEqual({ amount: 'sum' })
    expect(
      setCalculation({ amount: 'sum', x: 'count' }, 'amount', null),
    ).toEqual({ x: 'count' })
  })

  it('formats counts, percents, sums and dates as the cells do', () => {
    window.sysdefaults.date_format = 'yyyy-mm-dd'
    const currency = { fieldname: 'amount', fieldtype: 'Currency' }
    const formatters = {
      Currency: (fieldname, record) => `₹ ${record[fieldname]}`,
    }
    expect(formatCalculation('count', 1200, currency)).toBe(
      (1200).toLocaleString(),
    )
    expect(formatCalculation('percent_filled', 66.7, currency)).toBe('66.7%')
    expect(formatCalculation('sum', 400, currency, formatters)).toBe('₹ 400')
    expect(formatCalculation('average', 2.345, { fieldtype: 'Int' })).toBe(
      (2.35).toLocaleString(),
    )
    expect(formatCalculation('average', null, currency)).toBe('')
    expect(
      formatCalculation('earliest', '2026-01-10', {
        fieldname: 'close_date',
        fieldtype: 'Date',
      }),
    ).toMatch(/2026/)
    expect(getCalculationLabel('percent_filled')).toBe('Filled')
    delete window.sysdefaults.date_format
  })

  it("offers Calculate in a column header's menu, with None once one is set", () => {
    const set = vi.fn()
    const [group] = getHeaderMenu({ fieldtype: 'Date', calculation: null, set })
    const [calculate] = group.options
    expect(calculate.label).toBe('Calculate')
    expect(calculate.submenu.map((o) => o.label)).toEqual([
      'Count',
      'Empty',
      'Filled',
      'Filled (percent)',
      'Earliest',
      'Latest',
    ])
    calculate.submenu[4].onClick()
    expect(set).toHaveBeenCalledWith('earliest')

    const [withOne] = getHeaderMenu({
      fieldtype: 'Data',
      calculation: 'count',
      set,
    })
    const submenu = withOne.options[0].submenu
    expect(submenu[0].label).toBe('None')
    expect(submenu.find((o) => o.selected).label).toBe('Count')
  })
})
