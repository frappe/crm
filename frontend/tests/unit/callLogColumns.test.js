// The Call Logs list's cells (CALL_COLUMNS in doctypes/crm_call_log/list.js).
vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    getUser: (email) => ({ full_name: { 'priya@a.com': 'Priya Shah' }[email] }),
  }),
}))

import callList, { CALL_COLUMNS } from '@pages/doctypes/crm_call_log/list'
import { getPhoneRowParts, getPhoneTitle } from '@/utils/genericListPhone'
import { formatCell, getCellProperty } from '@/utils/pageExtensions'
import callLogMeta from '../../../crm/fcrm/doctype/crm_call_log/crm_call_log.json'

const cell = (fieldname) => ({ fieldname, ...CALL_COLUMNS[fieldname] })

function getOptions(fieldname) {
  const field = callLogMeta.fields.find((f) => f.fieldname === fieldname)
  return field.options.split('\n').filter(Boolean)
}

const outgoing = {
  name: 'c1',
  type: 'Outgoing',
  status: 'Completed',
  caller: 'priya@a.com',
  from: '+918069450000',
  to: '+14155550123',
  duration: 252,
  _contact: { full_name: 'Daniel Brooks', image: null },
}
const incomingUnknown = {
  name: 'c2',
  type: 'Incoming',
  status: 'No Answer',
  receiver: 'priya@a.com',
  from: '+12125550147',
  to: '+918069450000',
  duration: 0,
  _contact: null,
}

describe('Call Log columns', () => {
  it('map each type and status option, and only those', () => {
    expect(Object.keys(CALL_COLUMNS.type.icon).sort()).toEqual(
      getOptions('type').sort(),
    )
    expect(Object.keys(CALL_COLUMNS.status.badge).sort()).toEqual(
      getOptions('status').sort(),
    )
  })

  it('draw the type icon and the status as the call reads it', () => {
    expect(getCellProperty(cell('type'), 'icon', outgoing)).toBe(
      'lucide-phone-outgoing',
    )
    expect(formatCell(cell('status'), incomingUnknown)).toBe('Missed Call')
    expect(getCellProperty(cell('status'), 'badge', incomingUnknown)).toBe(
      'red',
    )
  })

  it('show a short length, and nothing for a call no one answered', () => {
    expect(formatCell(cell('duration'), outgoing)).toBe('4m 12s')
    expect(getCellProperty(cell('duration'), 'icon', outgoing)).toBe(
      'lucide-clock',
    )
    expect(formatCell(cell('duration'), incomingUnknown)).toBe('')
    expect(getCellProperty(cell('duration'), 'icon', incomingUnknown)).toBe(
      null,
    )
  })

  it('keep the call button on the other party’s number only', () => {
    expect(formatCell(cell('to'), outgoing)).toBe('+1 415 555 0123')
    expect(getCellProperty(cell('to'), 'fieldActions', outgoing)).toBe(true)
    expect(getCellProperty(cell('from'), 'fieldActions', outgoing)).toBe(null)
    expect(getCellProperty(cell('from'), 'fieldActions', incomingUnknown)).toBe(
      true,
    )
    expect(getCellProperty(cell('to'), 'fieldActions', incomingUnknown)).toBe(
      null,
    )
  })

  it('title a phone row by the other party, else their number', () => {
    expect(callList.rowTitle(outgoing)).toBe('Daniel Brooks')
    expect(callList.rowTitle(incomingUnknown)).toBe('+1 212 555 0147')
  })

  it('title a phone row through rowTitle, and leave the ID column its ID', () => {
    const parts = getPhoneRowParts([], callLogMeta)
    const scriptColumns = Object.entries(CALL_COLUMNS).map(
      ([fieldname, column]) => ({ fieldname, ...column }),
    )
    const row = { ...outgoing, id: 'CA1f2e' }
    expect(parts.titleKey).toBe('id')
    expect(CALL_COLUMNS.id).toBeUndefined()
    expect(getPhoneTitle(row, parts, scriptColumns, callList.rowTitle)).toBe(
      'Daniel Brooks',
    )
    expect(getPhoneTitle(row, parts, scriptColumns)).toBe('CA1f2e')
  })

  it('read a phone row line as type, then the user', () => {
    expect(formatCell(cell('caller'), outgoing)).toBe('Outgoing')
    expect(formatCell(cell('receiver'), outgoing)).toBe('Priya Shah')
    expect(formatCell(cell('receiver'), incomingUnknown)).toBe('Priya Shah')
  })
})
