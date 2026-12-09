// A list script's formatted Phone or Email cell keeps its call or email button
// (pageExtensions.getCellActionField), unless `fieldActions` hides it.
import { getCellActionField } from '@/utils/pageExtensions'

const phone = { fieldname: 'to', fieldtype: 'Data', options: 'Phone' }

describe('getCellActionField', () => {
  it('keeps the button on a formatted cell', () => {
    const column = { fieldname: 'to', format: (value) => `~${value}` }
    expect(getCellActionField(column, { to: '+1415' }, phone)).toBe(phone)
  })

  it('hides it where fieldActions says so, row by row', () => {
    const column = {
      fieldname: 'to',
      format: String,
      fieldActions: (value, row) => row.type === 'Outgoing',
    }
    expect(
      getCellActionField(column, { to: '1', type: 'Outgoing' }, phone),
    ).toBe(phone)
    expect(
      getCellActionField(column, { to: '1', type: 'Incoming' }, phone),
    ).toBeNull()
    expect(
      getCellActionField(
        { ...column, fieldActions: false },
        { to: '1' },
        phone,
      ),
    ).toBeNull()
  })

  it('draws none on an empty cell or a field with no actions', () => {
    const column = { fieldname: 'to', format: String }
    expect(getCellActionField(column, { to: '' }, phone)).toBeNull()
    expect(getCellActionField(column, { to: '1' }, null)).toBeNull()
  })
})
