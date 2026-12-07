import ContactModal from '@/components/Modals/ContactModal.vue'
import { useDocument } from '@/data/document'
import { showComponentDialog } from '@/utils/componentDialogs'
import { withRecipientConfirmation } from '@/utils/whatsappRecipient'
import { call, createResource, toast } from 'frappe-ui'

const DEAL_API = 'crm.fcrm.doctype.crm_deal.crm_deal'

/**
 * A deal's contacts, primary first (get_deal_contacts), and the changes to
 * them, each saved at once. Remove and Set as primary ask first when they
 * would move the deal's WhatsApp conversation to another number.
 */
export function useDealContacts(dealId) {
  const contacts = createResource({
    url: 'crm.fcrm.doctype.crm_deal.api.get_deal_contacts',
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
      call(`${DEAL_API}.add_contact`, { deal: dealId, contact }),
    )
    if (added) toast.success(__('Contact Added'))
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
  }

  // the contact form, with the typed name and the deal's organization filled
  // in; the new contact joins the deal
  function create(fullName, organization) {
    const [firstName, ...lastName] = (fullName || '').trim().split(/\s+/)
    showComponentDialog(ContactModal, {
      contact: {
        first_name: firstName,
        last_name: lastName.join(' '),
        company_name: organization,
      },
      options: { redirect: false, afterInsert: (doc) => add(doc.name) },
    })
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

  return { contacts, reload, add, remove, setPrimary, create, getPickerFilters }
}
