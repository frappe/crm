// formatCurrency (utils/numberFormat.js): the symbol, its side and the number format
// come from the Currency record sent with the page boot, like the desk's fmt_money.
import { formatCurrency } from '@/utils/numberFormat'

const CURRENCY_INFO = {
  PLN: { symbol: 'zł', symbol_on_right: 1, number_format: '# ###,##' },
  HUF: { symbol: 'Ft', symbol_on_right: 1, number_format: '# ###,##' },
  RON: { symbol: 'lei', symbol_on_right: 1, number_format: '#.###,##' },
  EUR: { symbol: '€', symbol_on_right: 0, number_format: '' },
  USD: { symbol: '$', symbol_on_right: 0, number_format: '#,###.##' },
}

describe('formatCurrency', () => {
  let sysdefaults

  beforeEach(() => {
    sysdefaults = window.sysdefaults
    window.sysdefaults = { currency: 'USD' }
    window.currency_info = CURRENCY_INFO
  })

  afterEach(() => {
    window.sysdefaults = sysdefaults
    delete window.currency_info
  })

  it('puts the symbol on the right when the Currency says so', () => {
    expect(formatCurrency(1234567.89, '', 'PLN')).toBe('1 234 567,89 zł')
    expect(formatCurrency(2500000, '', 'HUF')).toBe('2 500 000,00 Ft')
  })

  it('uses the symbol of the Currency record, not the currency code', () => {
    expect(formatCurrency(98765.4, '', 'RON')).toBe('98.765,40 lei')
  })

  it('keeps the symbol on the left when symbol_on_right is off', () => {
    expect(formatCurrency(7777.77, '', 'USD')).toBe('$ 7,777.77')
    expect(formatCurrency(5000.5, '', 'EUR')).toBe('€ 5,000.50')
  })

  it('uses the Currency number format only when no format is passed', () => {
    expect(formatCurrency(1234.5, '#,###.##', 'PLN')).toBe('1,234.50 zł')
  })

  it('falls back to the site number format when the Currency has none', () => {
    window.sysdefaults = { currency: 'USD', number_format: '#.###,##' }
    expect(formatCurrency(1234.5, '', 'EUR')).toBe('€ 1.234,50')
  })

  it('keeps the old behaviour for a currency without a record', () => {
    delete window.currency_info
    expect(formatCurrency(1234.5, '', 'USD')).toBe('$ 1,234.50')
  })

  it('falls back to the browser symbol when the record has no symbol', () => {
    window.currency_info = {
      USD: { symbol: '', symbol_on_right: 1, number_format: '' },
    }
    expect(formatCurrency(1234.5, '', 'USD')).toBe('1,234.50 $')
  })

  it('falls back to the browser lookup for a currency missing from the map', () => {
    expect(formatCurrency(1234.5, '', 'GBP')).toBe('£ 1,234.50')
  })

  it('combines an explicit format with the symbol on the right', () => {
    expect(formatCurrency(1234567.5, '#.###,##', 'HUF')).toBe('1.234.567,50 Ft')
  })

  it('formats a plain number when there is no currency', () => {
    expect(formatCurrency(1234.5, '', '')).toBe('1,234.50')
  })

  it('handles negative amounts on the right', () => {
    expect(formatCurrency(-1234.5, '', 'PLN')).toBe('-1 234,50 zł')
  })
})
