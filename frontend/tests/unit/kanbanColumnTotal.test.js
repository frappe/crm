import {
  formatColumnTotal,
  getColumnTotalLabel,
  getColumnTotalOptions,
  getPickedColumnTotal,
  isColumnTotalShown,
} from '@/utils/kanbanColumnTotal'

const FIELDS = [
  { fieldname: 'status', fieldtype: 'Select', label: 'Status' },
  { fieldname: 'deal_value', fieldtype: 'Currency', label: 'Deal value' },
  { fieldname: 'probability', fieldtype: 'Percent', label: 'Probability' },
  { fieldname: 'secret', fieldtype: 'Float', label: 'Secret', hidden: 1 },
]

describe('kanban column total', () => {
  beforeEach(() => {
    window.sysdefaults = { currency: 'INR', number_format: '#,##,###.##' }
  })

  it('offers None, then the sum of each shown number field', () => {
    expect(getColumnTotalOptions(FIELDS)).toEqual([
      { label: 'None', value: '' },
      { label: 'Sum of Deal value', value: 'deal_value' },
      { label: 'Sum of Probability', value: 'probability' },
    ])
    expect(getPickedColumnTotal('deal_value')).toEqual({
      function: 'sum',
      fieldname: 'deal_value',
    })
    expect(getPickedColumnTotal('')).toBeNull()
  })

  it('labels the picked total, an average saved elsewhere too', () => {
    const sum = getPickedColumnTotal('deal_value')
    expect(getColumnTotalLabel(sum, FIELDS)).toBe('Sum of Deal value')
    const avg = { function: 'avg', fieldname: 'probability' }
    expect(getColumnTotalLabel(avg, FIELDS)).toBe('Average of Probability')
    expect(getColumnTotalLabel(null, FIELDS)).toBe('None')
  })

  it('shows the currency symbol only for converted totals', () => {
    const info = { function: 'sum', fieldtype: 'Currency', currency: 'INR' }
    expect(formatColumnTotal(1240000, { ...info, is_converted: true })).toBe(
      '₹ 12,40,000',
    )
    expect(formatColumnTotal(1240000, info)).toBe('12,40,000')
    expect(formatColumnTotal(1240000, null)).toBe('')
  })

  it('hides a total of 0 or no value, as in empty columns', () => {
    const info = { function: 'sum', fieldtype: 'Currency', currency: 'INR' }
    expect(isColumnTotalShown(1240000, info)).toBe(true)
    expect(isColumnTotalShown(-500, info)).toBe(true)
    expect(isColumnTotalShown(0, info)).toBe(false)
    expect(isColumnTotalShown('0', info)).toBe(false)
    expect(isColumnTotalShown(null, info)).toBe(false)
    expect(isColumnTotalShown(undefined, info)).toBe(false)
    expect(isColumnTotalShown(1240000, null)).toBe(false)
  })
})
