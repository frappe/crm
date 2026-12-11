// The actions a found record's level offers, from its search row and
// get_record_actions' answer (`facts`); recordActionsLevel.js runs them.

// the types whose record page has a Calls tab (crm_pages salesActivities.js)
export const LOG_CALL_DOCTYPES = ['CRM Lead', 'CRM Deal']
// a search_records row's own email and phone, before get_record_actions answers
const ROW_EMAIL_FIELDS = ['email', 'email_id']
const ROW_PHONE_FIELDS = ['mobile_no', 'phone']

/**
 * The record's email and phone: the first set Email and Phone field of
 * `facts` (get_record_actions), else the search row's own.
 */
export function getRecordContact(row, facts) {
  const first = (values) => Object.values(values || {})[0] || null
  const fromRow = (fields) =>
    fields.map((field) => row[field]).find(Boolean) || null
  return {
    email: facts ? first(facts.emails) : fromRow(ROW_EMAIL_FIELDS),
    phone: facts ? first(facts.phones) : fromRow(ROW_PHONE_FIELDS),
  }
}

/**
 * The actions a record's level offers, in order, each `{ key, value }`.
 * `facts` is null until get_record_actions answers: the rows that need it
 * wait. `phone` leaves out Open in new tab; `canLogCall` is the user's right
 * to create a call log; `assigneeNames` names the record's assignees.
 */
export function getRecordActions(row, facts, options = {}) {
  const { phone = false, canLogCall = false, assigneeNames = [] } = options
  const contact = getRecordContact(row, facts)
  const status = facts?.statuses.length ? facts.status : null
  const actions = [
    { key: 'open' },
    !phone && { key: 'new-tab' },
    facts?.can_write && { key: 'assign', value: joinNames(assigneeNames) },
    facts?.statuses.length && { key: 'status', value: status && __(status) },
    canLogCall &&
      LOG_CALL_DOCTYPES.includes(row.doctype) &&
      contact.phone && { key: 'log-call' },
    facts?.can_email && contact.email && { key: 'email' },
    contact.email && { key: 'copy-email', value: contact.email },
    contact.phone && { key: 'copy-phone', value: contact.phone },
    { key: 'copy-link' },
  ]
  return actions.filter(Boolean)
}

/** "Arjun Mehta", or "Arjun Mehta +2" for three; null for none. */
export function joinNames(names) {
  if (!names.length) return null
  return names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0]
}
