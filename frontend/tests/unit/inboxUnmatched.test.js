import router from '@/router'
import {
  getInboxFilters,
  getRowSenderName,
  getRowTitle,
  getSenderAddress,
  isUnmatched,
  oneRowPerRecord,
} from '@/utils/inbox'
import { getLeadValues, getLinkOptions } from '@/utils/inboxUnmatched'

const filtersAt = (path) => getInboxFilters(router.resolve(path))

// Unmatched rows: a sender on no lead or deal, no title
const emailRow = {
  name: 'u1',
  user: 'ana',
  sender: 'jordan@brightpath.io',
  sender_name: 'Jordan Blake',
  last_preview: 'Partnership inquiry',
}
const phoneRow = {
  name: 'u2',
  user: 'ana',
  sender: '+919820144312',
  sender_name: '',
}

describe('Unmatched route', () => {
  it('lists my own senders on every channel, whatever the query says', () => {
    expect(
      filtersAt(
        '/inbox/unmatched?scope=all&user=x&channel=WhatsApp&unread=1&view=v1',
      ),
    ).toEqual({
      folder: 'Unmatched',
      scope: 'me',
      user: null,
      channel: null,
      unread: null,
    })
  })

  it('reads the open sender from the path', () => {
    expect(router.resolve('/inbox/unmatched/u1').params).toMatchObject({
      folder: 'unmatched',
      item: 'u1',
    })
    expect(
      router.resolve({
        name: 'Inbox',
        params: { folder: 'unmatched', item: 'u1' },
      }).fullPath,
    ).toBe('/inbox/unmatched/u1')
  })

  it('keeps a bare /inbox and its query on the Inbox folder', () => {
    expect(filtersAt('/inbox?scope=all').folder).toBe('Inbox')
  })
})

describe('Unmatched rows', () => {
  it('titles a row by its sender: name, else address or grouped number', () => {
    expect(isUnmatched(emailRow)).toBe(true)
    expect(getRowTitle(emailRow)).toBe('Jordan Blake')
    expect(getRowTitle(phoneRow)).toBe('+91 98201 44312')
    // a country code with no grouping rule keeps its plus
    expect(getRowTitle({ ...phoneRow, sender: '+2348031234567' })).toBe(
      '+234803123 4567',
    )
    expect(getSenderAddress(emailRow)).toBe('jordan@brightpath.io')
    // the title already names the sender
    expect(getRowSenderName(emailRow)).toBe('')
  })

  it('keeps each sender its own row: none of them is on a record', () => {
    expect(oneRowPerRecord([emailRow, phoneRow], 'ana')).toHaveLength(2)
  })

  it('a record row keeps its title', () => {
    const row = {
      reference_doctype: 'CRM Lead',
      reference_name: 'CRM-LEAD-1',
      title: 'Ravi',
    }
    expect(isUnmatched(row)).toBe(false)
    expect(getRowTitle(row)).toBe('Ravi')
  })
})

describe('Create lead', () => {
  it("fills the lead from the sender's name and address or number", () => {
    expect(getLeadValues(emailRow)).toEqual({
      first_name: 'Jordan',
      last_name: 'Blake',
      email: 'jordan@brightpath.io',
    })
    expect(getLeadValues(phoneRow)).toEqual({
      first_name: '',
      last_name: '',
      mobile_no: '+919820144312',
    })
  })
})

describe('Link options', () => {
  it('labels leads and deals with their kind and status, the same name apart', () => {
    const found = [
      { doctype: 'CRM Deal', name: 'X', title: 'Brightpath Logistics' },
      { doctype: 'CRM Lead', name: 'X', title: 'Jordan Blake' },
    ]
    const statuses = [
      { doctype: 'CRM Lead', name: 'X', status: 'New' },
      { doctype: 'CRM Deal', name: 'X', status: 'Qualification' },
    ]
    expect(getLinkOptions(found, statuses)).toMatchObject([
      { label: 'Brightpath Logistics', kind: 'Deal', status: 'Qualification' },
      { label: 'Jordan Blake', kind: 'Lead', status: 'New' },
    ])
    expect(getLinkOptions(found)[0].status).toBe('')
  })
})
