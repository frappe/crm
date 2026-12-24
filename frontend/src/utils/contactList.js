/** Fields a contact row needs that a Contact list view may not show. */
export const CONTACT_ROW_FIELDS = ['full_name', 'image', 'designation']

/**
 * One line of a contact card, from a useContactFields field: its primary
 * option, every option with the primary first, and how many others the
 * `+N` chip counts.
 */
export function getCardLine(field) {
  const options = field?.options || []
  const primary = options.find((option) => option.selected) || null
  const others = options.filter((option) => option !== primary)
  return {
    primary,
    options: primary ? [primary, ...others] : others,
    moreCount: others.length,
  }
}

/**
 * A Deal's contact row or a Contact document as the document useContactFields
 * edits. Null when it has no email and phone lists, which then load apart.
 */
export function toContactDoc(contact) {
  if (!contact?.email_ids || !contact?.phone_nos) return null
  return {
    name: contact.name,
    email_id: contact.email_id ?? contact.email ?? '',
    mobile_no: contact.mobile_no || '',
    email_ids: contact.email_ids,
    phone_nos: contact.phone_nos,
  }
}

/** The name a contact row shows: its full name, else its first name, else its ID. */
export function getContactName(contact) {
  return contact?.full_name || contact?.first_name || contact?.name || ''
}
