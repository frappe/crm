import { getCardLine, getContactName, toContactDoc } from '@/utils/contactList'

const option = (value, selected = false) => ({ name: value, value, selected })

describe('getCardLine', () => {
  it('puts the primary first and counts the others', () => {
    const field = { options: [option('b@x.io'), option('a@x.io', true)] }
    const line = getCardLine(field)
    expect(line.primary.value).toBe('a@x.io')
    expect(line.options.map((o) => o.value)).toEqual(['a@x.io', 'b@x.io'])
    expect(line.moreCount).toBe(1)
  })

  it('has no chip for one value, and no primary for none', () => {
    expect(getCardLine({ options: [option('a', true)] }).moreCount).toBe(0)
    const empty = getCardLine({ options: [] })
    expect(empty.primary).toBeNull()
    expect(empty.moreCount).toBe(0)
  })

  it('counts every value when none is primary', () => {
    const line = getCardLine({ options: [option('a'), option('b')] })
    expect(line.primary).toBeNull()
    expect(line.moreCount).toBe(2)
  })
})

describe('toContactDoc', () => {
  it('reads a deal contact row as a Contact document', () => {
    const row = {
      name: 'C-1',
      email: 'a@x.io',
      mobile_no: '+1',
      email_ids: [{ name: 'e1', email_id: 'a@x.io' }],
      phone_nos: [],
    }
    expect(toContactDoc(row)).toEqual({
      name: 'C-1',
      email_id: 'a@x.io',
      mobile_no: '+1',
      email_ids: row.email_ids,
      phone_nos: [],
    })
  })

  it('is null for a list row without the email and phone lists', () => {
    expect(toContactDoc({ name: 'C-1', email_id: 'a@x.io' })).toBeNull()
  })
})

describe('getContactName', () => {
  it('falls back from full name to first name to ID', () => {
    expect(getContactName({ name: 'C-1', full_name: 'Ann Lee' })).toBe(
      'Ann Lee',
    )
    expect(getContactName({ name: 'C-1', first_name: 'Ann' })).toBe('Ann')
    expect(getContactName({ name: 'C-1' })).toBe('C-1')
  })
})
