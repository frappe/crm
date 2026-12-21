import { isEmailSender } from '@/utils/inbox'
import { call, frappeRequest } from 'frappe-ui'

const DOCTYPES = ['CRM Lead', 'CRM Deal']
const KINDS = { 'CRM Lead': 'Lead', 'CRM Deal': 'Deal' }

/** The leads and deals the text finds, with their status, as the Link dialog's options. */
export async function findLinkOptions(text) {
  const found = await frappeRequest({
    url: 'crm.api.search.search_records',
    method: 'POST',
    params: { query: text, doctypes: DOCTYPES, limit: 5 },
  })
  return getLinkOptions(found, await getStatuses(found))
}

/**
 * search_records rows as Combobox options, newest first as found: the title,
 * the record (`doctype`, `name`, `title`), its Lead or Deal kind and `statuses`' status.
 */
export function getLinkOptions(found, statuses = []) {
  const statusOf = new Map(
    statuses.map((row) => [`${row.doctype}\u0000${row.name}`, row.status]),
  )
  return found.map((row) => ({
    label: row.title || row.name,
    value: `${row.doctype}\u0000${row.name}`,
    doctype: row.doctype,
    name: row.name,
    title: row.title || row.name,
    kind: __(KINDS[row.doctype] || row.doctype),
    status: statusOf.get(`${row.doctype}\u0000${row.name}`) || '',
  }))
}

// one list per doctype; without them the options show no status
async function getStatuses(found) {
  const lists = await Promise.all(
    DOCTYPES.map((doctype) => {
      const names = found
        .filter((row) => row.doctype === doctype)
        .map((row) => row.name)
      if (!names.length) return []
      return call('frappe.client.get_list', {
        doctype,
        filters: { name: ['in', names] },
        fields: ['name', 'status'],
      }).then((rows) => rows.map((row) => ({ ...row, doctype })))
    }),
  ).catch(() => [])
  return lists.flat()
}

/** A lead's fields from an Unmatched sender: their name, and the address or number they wrote from. */
export function getLeadValues(row) {
  const [firstName, ...rest] = (row.sender_name || '').trim().split(/\s+/)
  const contact = isEmailSender(row)
    ? { email: row.sender }
    : { mobile_no: row.sender }
  return {
    first_name: firstName || '',
    last_name: rest.join(' '),
    ...contact,
  }
}
