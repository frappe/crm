import { useDealContacts } from '@/composables/dealContacts'
import { findPerson } from '@/utils/inbox'
import { computed, inject, provide, shallowRef } from 'vue'

const PEOPLE = Symbol('inboxPeople')

/**
 * Gives the Inbox pane's hover cards, and a record's WhatsApp tab, the open record's people: the lead
 * itself, or the deal's contacts, which load when the first card opens, and
 * the deal itself.
 * `doc` is the record's document, a computed.
 */
export function provideRecordPeople(record, doc) {
  const contacts = shallowRef(null)
  const isDeal = record.doctype === 'CRM Deal'

  // a deal's own name, email and phone stand for a person without a contact
  const people = computed(() => {
    if (!doc.value.name) return []
    const own = recordPerson(doc.value)
    if (!isDeal) return [own]
    const rows = contacts.value?.data || []
    return [...rows.map((row) => contactPerson(row, doc.value)), own]
  })

  const recordPeople = {
    load() {
      if (isDeal && !contacts.value)
        contacts.value = useDealContacts(record.name).contacts
    },
    /** The person `{ contact, label, email, phone }` stands for, or null. */
    find: (who) => findPerson(people.value, who),
  }
  provide(PEOPLE, recordPeople)
  return recordPeople
}

/** The pane's people, or null outside the pane. */
export function useRecordPeople() {
  return inject(PEOPLE, null)
}

// a lead or deal's own person fields
function recordPerson(record) {
  return {
    full_name:
      record.lead_name ||
      [record.first_name, record.last_name].filter(Boolean).join(' '),
    image: record.image,
    details: [record.job_title, record.organization],
    email: record.email,
    phone: record.mobile_no || record.phone,
    emails: [record.email],
    phones: [record.mobile_no, record.phone],
  }
}

function contactPerson(contact, deal) {
  return {
    contact: contact.name,
    full_name: contact.full_name,
    image: contact.image,
    details: [contact.designation, deal.organization],
    email: contact.email,
    phone: contact.mobile_no,
    emails: [
      contact.email,
      ...(contact.email_ids || []).map((row) => row.email_id),
    ],
    phones: [
      contact.mobile_no,
      ...(contact.phone_nos || []).map((row) => row.phone),
    ],
    route: { name: 'Contact', params: { contactId: contact.name } },
  }
}
