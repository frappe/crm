import { callEnabled } from '@/composables/telephony'
import { useDocument } from '@/data/document'
import { globalStore } from '@/stores/global'
import { createFromList } from '@/utils/createRecord'
import { getContactName } from '@/utils/contactList'
import { withRecipientConfirmation } from '@/utils/whatsappRecipient'
import { call, createResource, toast } from 'frappe-ui'

const DEAL_API = 'crm.api.deal'

/**
 * A deal's contacts, primary first (get_deal_contacts), and the changes to
 * them, each saved at once. Each asks first when it would move a WhatsApp
 * chat onto or off the deal.
 */
export function useDealContacts(dealId) {
  const contacts = createResource({
    url: 'crm.api.deal.ui.get_deal_contacts',
    method: 'GET',
    params: { name: dealId },
    cache: ['deal_contacts', dealId],
  })
  if (!contacts.data && !contacts.loading) contacts.fetch()

  // the primary contact's email and mobile are copied onto the deal; unsaved
  // edits are never replaced
  function reload() {
    const { document } = useDocument('CRM Deal', dealId)
    if (!document.isDirty) document.reload()
    return contacts.reload()
  }

  async function add(contact) {
    if (contacts.data?.some((row) => row.name === contact)) {
      toast.error(__('Contact Already Added'))
      return
    }
    const added = await run(() =>
      withRecipientConfirmation((confirm) =>
        call(`${DEAL_API}.add_contact`, { deal: dealId, contact, ...confirm }),
      ),
    )
    if (added) toast.success(__('Contact Added'))
    return added
  }

  async function remove(contact) {
    const removed = await run(() =>
      withRecipientConfirmation((confirm) =>
        call(`${DEAL_API}.remove_contact`, {
          deal: dealId,
          contact,
          ...confirm,
        }),
      ),
    )
    if (removed) toast.success(__('Contact Removed'))
  }

  async function setPrimary(contact) {
    const set = await run(() =>
      withRecipientConfirmation((confirm) =>
        call(`${DEAL_API}.set_primary_contact`, {
          deal: dealId,
          contact,
          ...confirm,
        }),
      ),
    )
    if (set) toast.success(__('Primary Contact Set'))
    return set
  }

  async function makePrimary(contact) {
    const onDeal = contacts.data?.some((row) => row.name === contact)
    if (onDeal || (await add(contact))) return setPrimary(contact)
  }

  // the contact form, with the typed name and the deal's organization filled
  // in; the new contact joins the deal
  async function create(fullName, organization) {
    const [firstName, ...lastName] = (fullName || '').trim().split(/\s+/)
    const doc = await createFromList('Contact', {
      first_name: firstName,
      last_name: lastName.join(' '),
      company_name: organization,
    })
    if (doc?.name) add(doc.name)
  }

  // the picker's filters: contacts already on the deal are left out
  function getPickerFilters() {
    const names = (contacts.data || []).map((row) => row.name)
    return names.length ? { name: ['not in', names] } : {}
  }

  // a change the user backed out of resolves to nothing, and reloads nothing
  async function run(request) {
    let result
    try {
      result = await request()
    } catch (error) {
      toast.error(error.messages?.[0] || __('Could not update the contacts'))
      return null
    }
    if (result) await reload()
    return result
  }

  return {
    contacts,
    reload,
    add,
    remove,
    setPrimary,
    makePrimary,
    create,
    getPickerFilters,
  }
}

/**
 * The Contacts section's palette commands, as its rows' menus and buttons
 * do: each picks the contact in a second step. Call needs calling on, Email
 * a record that takes email (`writeEmail`).
 */
export function getDealContactCommands({ docname, doc, isPhone, writeEmail }) {
  const deal = useDealContacts(docname)
  const { contacts, setPrimary, remove } = deal
  const rows = contacts.data || []
  const step = (label, icon, keywords, toItem) => ({
    label,
    icon,
    keywords: `contact ${keywords}`,
    disabled: !rows.length,
    note: rows.length ? '' : __('No contacts yet'),
    items: () =>
      rows.map((contact) => ({
        label: getContactName(contact),
        ...toItem(contact),
      })),
  })
  return [
    // a phone adds one from its tab's +, in a sheet
    !isPhone && {
      label: __('Add contact'),
      icon: 'lucide-user-plus',
      keywords: 'contact new link',
      items: () => getContactPicks(deal, doc?.organization),
    },
    step(__('Set primary contact'), 'lucide-star', 'main', (contact) => ({
      checked: Boolean(contact.is_primary),
      note: contact.is_primary ? __('Primary') : '',
      run: () => contact.is_primary || setPrimary(contact.name),
    })),
    step(
      __('Remove contact'),
      'lucide-user-minus',
      'unlink delete',
      (contact) => ({
        run: () => remove(contact.name),
      }),
    ),
    callEnabled.value &&
      step(__('Call contact'), 'lucide-phone', 'phone dial', (contact) =>
        reachable(contact.mobile_no, __('No mobile number'), () =>
          globalStore().makeCall(contact.mobile_no),
        ),
      ),
    writeEmail &&
      step(__('Email contact'), 'lucide-mail', 'write send', (contact) =>
        reachable(contact.email, __('No email'), () =>
          writeEmail(contact.email),
        ),
      ),
  ].filter(Boolean)
}

// a contact with no number or address shows, greyed with the reason
function reachable(address, reason, run) {
  return address ? { note: address, run } : { disabled: true, note: reason }
}

// as the section's + lists them: contacts not on the deal, the ones at its
// organization first, then Create new contact
async function getContactPicks(deal, organization) {
  const filters = deal.getPickerFilters()
  const search = (extra) =>
    call('frappe.desk.search.search_link', {
      doctype: 'Contact',
      txt: '',
      filters: { ...filters, ...extra },
      page_length: 50,
    })
  const [atOrganization, all] = await Promise.all([
    organization ? search({ company_name: organization }) : [],
    search({}),
  ])
  const first = new Set(atOrganization.map((result) => result.value))
  const pick = (result, note) => ({
    label: result.label || result.value,
    note,
    run: () => deal.add(result.value),
  })
  return [
    ...atOrganization.map((result) => pick(result, organization)),
    ...all
      .filter((result) => !first.has(result.value))
      .map((result) => pick(result, withoutName(result))),
    // the typed text is the new contact's name
    {
      label: __('Create new contact'),
      icon: 'lucide-plus',
      alwaysShown: true,
      run: (typed) => deal.create(typed, organization),
    },
  ]
}

// search_link describes a contact by its name, then its email
function withoutName({ label, description = '' }) {
  if (description === label) return ''
  const prefix = `${label}, `
  return description.startsWith(prefix)
    ? description.slice(prefix.length)
    : description
}
