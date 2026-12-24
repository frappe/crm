import { EnrichAction, getEnrichCommands } from '@/components/enrichAction'
import ContactsIcon from '@/components/Icons/ContactsIcon.vue'
import DealsIcon from '@/components/Icons/DealsIcon.vue'
import { getAddressFieldItem } from '@/composables/addressField'
import { useDocument } from '@/data/document'
import { toast } from 'frappe-ui'
import { markRaw, nextTick } from 'vue'

export default {
  header: {
    enrich: { component: EnrichAction, commands: getEnrichCommands },
  },
  tabs: {
    deals: {
      label: 'Deals',
      icon: markRaw(DealsIcon),
      linkedList: {
        doctype: 'CRM Deal',
        fieldname: 'organization',
        label: 'Deal',
      },
    },
    connections: { hidden: true },
  },
  panelSections: {
    contacts: {
      label: () => __('Contacts'),
      icon: markRaw(ContactsIcon),
      // Contact.company_name is the only tie, so a contact that exists can join
      linkedList: {
        doctype: 'Contact',
        fieldname: 'company_name',
        label: 'Contact',
        addExisting: true,
      },
    },
  },
  order: {
    // a phone has no side panel, so it shows this as a tab after Deals
    tabs: ['deals', 'contacts'],
    // contacts first, as on the Deal page; connections after the Details
    // section (details_section of the Side Panel layout), as on a contact
    panelSections: ['contacts', 'details_section', 'connections'],
  },
  fields: {
    organization_name: { onChange: rename },
    address: getAddressFieldItem('CRM Organization'),
  },
}

// The name is the organization name, so an edit renames the record. The
// field goes back to its old value: the save after this hook sends nothing.
async function rename(page, value, oldValue) {
  const name = page.doc.name
  const newName = value?.trim()
  if (page.isNew || !newName) return
  page.doc.organization_name = oldValue
  if (newName === name) return
  // the rename opens the record afresh, which would drop other unsaved
  // edits; isDirty follows the reverted field after a tick
  await nextTick()
  if (useDocument('CRM Organization', name).document.isDirty) {
    toast.error(__('Save your other changes, then rename {0}', [name]))
    return
  }
  try {
    await page.call('frappe.client.rename_doc', {
      doctype: 'CRM Organization',
      old_name: name,
      new_name: newName,
    })
  } catch (error) {
    toast.error(error.messages?.[0] || __('Could not rename {0}', [name]))
    return
  }
  page.open('CRM Organization', newName)
}
