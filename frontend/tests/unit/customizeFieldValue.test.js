import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { getFieldText } from '@/components/CustomizeDialog/fieldValue'

describe('getFieldText', () => {
  let sysdefaults
  beforeEach(() => {
    sysdefaults = window.sysdefaults
    window.sysdefaults = { date_format: 'dd-mm-yyyy', time_format: 'HH:mm:ss' }
  })
  afterEach(() => (window.sysdefaults = sysdefaults))

  it('draws a Datetime in the site format, with no microseconds', () => {
    const field = { fieldname: 'due_date', fieldtype: 'Datetime' }
    const text = getFieldText(field, {
      due_date: '2026-12-11 00:32:50.846918',
    })
    expect(text).not.toContain('.846918')
    expect(text).toMatch(/^11-12-2026 \d\d:32:50$/)
  })

  it('draws a Date in the site format', () => {
    const field = { fieldname: 'closed_on', fieldtype: 'Date' }
    expect(getFieldText(field, { closed_on: '2026-12-15' })).toBe('15-12-2026')
  })

  it('keeps other values as they are, and an empty one empty', () => {
    expect(
      getFieldText({ fieldname: 'qty', fieldtype: 'Int' }, { qty: 0 }),
    ).toBe('0')
    expect(
      getFieldText({ fieldname: 'due', fieldtype: 'Date' }, { due: null }),
    ).toBe('')
  })
})
