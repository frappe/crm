import { formatPhone } from '@/utils/callLog'
import { getOtherNumber } from './callActions'

/**
 * Who a call log's `caller` or `receiver` cell shows: `{ user }` for the CRM
 * user's side, else the other party by its list row's `_contact` name, or by
 * number. `getUser(email)` gives a user's `full_name`.
 */
export function getCallParty(row, fieldname, getUser) {
  const isCaller = fieldname === 'caller'
  const isOther = isCaller === (row.type === 'Incoming')
  if (!isOther) {
    const user = row[fieldname]
    return {
      user,
      isNamed: Boolean(user),
      label: user ? getUser(user).full_name : '',
    }
  }
  const contact = row._contact
  const number = formatPhone(isCaller ? row.from : row.to)
  return {
    user: null,
    isNamed: Boolean(contact),
    label: contact?.full_name || number,
    image: contact?.image,
  }
}

/** A call's title, as a phone row shows it: the other party's name, else their number. */
export function getCallTitle(row) {
  return row._contact?.full_name || formatPhone(getOtherNumber(row))
}

/** Whether a number column is the other party's, the one a call button belongs on. */
export function isOtherPartyNumber(row, fieldname) {
  return fieldname === (row.type === 'Incoming' ? 'from' : 'to')
}

/**
 * How many rows the call's summary lists, from its record alone: its lead or
 * deal (or the "not linked" row), then its notes and tasks, as get_call_log
 * reads them. A skeleton draws as many, so nothing jumps when the call loads.
 */
export function getSummaryRowCount(doc) {
  if (!doc) return 1
  const linked = new Set(doc.note ? [`FCRM Note:${doc.note}`] : [])
  for (const link of doc.links || []) {
    if (['FCRM Note', 'CRM Task'].includes(link.link_doctype)) {
      linked.add(`${link.link_doctype}:${link.link_name}`)
    }
  }
  return 1 + linked.size
}
