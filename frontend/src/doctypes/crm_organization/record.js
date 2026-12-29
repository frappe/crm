import EnrichFromWebsite from '@/components/EnrichFromWebsite.vue'
import ContactsIcon from '@/components/Icons/ContactsIcon.vue'
import DealsIcon from '@/components/Icons/DealsIcon.vue'
import { getAddressFieldProperties } from '@/composables/addressField'
import { useDocument } from '@/data/document'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { toast } from 'frappe-ui'
import { h, markRaw, nextTick } from 'vue'

// the header's Enrich button; a finished run reloads the record
const EnrichAction = markRaw({
  inheritAttrs: false,
  props: ['doctype', 'docname', 'doc'],
  emits: ['reload'],
  setup:
    (props, { emit }) =>
    () =>
      h(EnrichFromWebsite, {
        doctype: props.doctype,
        docname: props.docname,
        website: props.doc?.website,
        onDone: () => emit('reload'),
      }),
})

export class CRMOrganization {
  onRender() {
    this.header = [{ name: 'enrich', component: EnrichAction }]
    this.tabs = [
      {
        name: 'Deals',
        icon: markRaw(DealsIcon),
        linkedList: {
          doctype: 'CRM Deal',
          fieldname: 'organization',
          label: 'Deal',
        },
      },
      { name: 'Connections', condition: false },
    ]
    // a phone has no side panel, so it shows this as a tab after Deals
    this.tabOrder = ['deals', 'contacts']
    this.panelSections = [
      {
        name: 'contacts',
        label: __('Contacts'),
        icon: markRaw(ContactsIcon),
        // Contact.company_name is the only tie, so a contact that exists can join
        linkedList: {
          doctype: 'Contact',
          fieldname: 'company_name',
          label: 'Contact',
          addExisting: true,
        },
      },
    ]
    // contacts first, as on the Deal page; connections after the Details
    // section (details_section of the Side Panel layout), as on a contact
    this.panelSectionOrder = ['contacts', 'details_section', 'connections']
    this.setFieldProperties(
      'address',
      getAddressFieldProperties('CRM Organization', () => this.doc.name),
    )
  }

  // The name is the organization name, so an edit renames the record. The
  // field goes back to its old value: the save after this hook sends nothing.
  async organization_name() {
    const name = this.doc.name
    const newName = this.value?.trim()
    if (this.doc.__newDocument || !name || !newName) return
    this.doc.organization_name = this.oldValue
    if (newName === name) return
    // the rename opens the record afresh, which would drop other unsaved
    // edits; isDirty follows the reverted field after a tick
    await nextTick()
    if (useDocument('CRM Organization', name).document.isDirty) {
      toast.error(__('Save your other changes, then rename {0}', [name]))
      return
    }
    try {
      await this.call('frappe.client.rename_doc', {
        doctype: 'CRM Organization',
        old_name: name,
        new_name: newName,
      })
    } catch (error) {
      toast.error(error.messages?.[0] || __('Could not rename {0}', [name]))
      return
    }
    this.router.push(getDoctypeRoute('CRM Organization', newName))
  }
}
