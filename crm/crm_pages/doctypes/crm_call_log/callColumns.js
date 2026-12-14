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

const REFERENCES = ['CRM Lead', 'CRM Deal']
// get_call_log lists at most this many notes and tasks
const LINKED_LIMIT = 50

/**
 * What a call's summary shows, from its list row (get_additional_list_data's
 * `_reference`, `_note_count`, `_task_count`) or its record (`links`, `note`):
 * `isLinked` (its lead or deal row, else the "not linked" row), `hasRecording`
 * and `linkedCount`, its notes and tasks, as get_call_log reads them. A
 * skeleton draws the same, so nothing jumps when the call loads.
 */
export function getSummaryShape(record) {
  if (!record) return { isLinked: false, hasRecording: false, linkedCount: 0 }
  const isRow = '_note_count' in record
  return {
    isLinked: isRow ? Boolean(record._reference) : isRecordLinked(record),
    hasRecording: Boolean(record.recording_url),
    linkedCount: isRow
      ? record._note_count + record._task_count
      : getLinkedCount(record),
  }
}

function isRecordLinked(record) {
  const links = record.links || []
  return (
    (REFERENCES.includes(record.reference_doctype) &&
      Boolean(record.reference_docname)) ||
    links.some((link) => REFERENCES.includes(link.link_doctype))
  )
}

function getLinkedCount(record) {
  const notes = new Set(record.note ? [record.note] : [])
  let tasks = 0
  for (const link of record.links || []) {
    if (link.link_doctype === 'FCRM Note') notes.add(link.link_name)
    if (link.link_doctype === 'CRM Task') tasks += 1
  }
  return Math.min(notes.size, LINKED_LIMIT) + Math.min(tasks, LINKED_LIMIT)
}
