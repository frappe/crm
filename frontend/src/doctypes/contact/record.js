import DealsIcon from '@/components/Icons/DealsIcon.vue'
import { getAddressFieldProperties } from '@/composables/addressField'
import { callEnabled } from '@/composables/telephony'
import { useContactFields } from '@/composables/useContactFields'
import { useDocument } from '@/data/document'
import { globalStore } from '@/stores/global'
import { computed, markRaw } from 'vue'

// what a change to the contact's emails or phones changes on the record
const CONTACT_VALUES = ['email_ids', 'phone_nos', 'email_id', 'mobile_no']

export class Contact {
  onRender() {
    // a New Contact dialog runs the script of the record it creates, which has
    // no name yet; it draws its own fields
    if (!this.doc.name) return
    // after Email in the panel's quick actions and the phone's bar
    this.quickActions = [
      {
        key: 'call',
        label: 'Call',
        icon: 'lucide-phone',
        condition: () => this.canCall(),
        run: () => globalStore().makeCall(this.doc.mobile_no),
      },
    ]
    this.tabs = [
      {
        name: 'Deals',
        icon: markRaw(DealsIcon),
        // a deal lists its contacts in its CRM Contacts table
        linkedList: {
          doctype: 'CRM Deal',
          childDoctype: 'CRM Contacts',
          fieldname: 'contact',
          label: 'Deal',
          defaults: () => this.getDealDefaults(),
        },
      },
      { name: 'Connections', condition: false },
    ]
    this.tabOrder = ['deals']
    // details_section is the Details section of Contact's Side Panel layout
    this.panelSectionOrder = ['details_section', 'connections']
    this.setContactFields()
    this.setFieldProperties('mobile_no', {
      label: 'Mobile Number',
      placeholder: __('Add Mobile Number...'),
    })
    this.setFieldProperties('company_name', {
      label: 'Organization',
      placeholder: __('Add Organization...'),
    })
    this.setFieldProperties(
      'address',
      getAddressFieldProperties('Contact', () => this.doc.name),
    )
  }

  // Email and mobile no pick the primary of the contact's emails and phones,
  // and add, edit and remove them. The page reads `options` through the
  // reactive document, which unwraps the computed, so they follow a reload.
  setContactFields() {
    const { document } = useDocument('Contact', this.doc.name)
    // each change reloads the contact, which would drop unsaved edits
    const contact = {
      get doc() {
        return document.doc
      },
      reload: () =>
        document.isDirty
          ? this.refreshContactValues(document)
          : document.reload(),
    }
    const transformField = useContactFields(contact)
    for (const fieldname of ['email_id', 'mobile_no']) {
      this.setFieldProperties(fieldname, {
        ...transformField({ fieldname }),
        options: computed(() => transformField({ fieldname }).options),
      })
    }
  }

  // only the emails, phones and modified come in; the user's edits stay
  async refreshContactValues(document) {
    const fresh = await this.call('frappe.client.get', {
      doctype: 'Contact',
      name: this.doc.name,
    })
    for (const key of [...CONTACT_VALUES, 'modified']) {
      document.doc[key] = fresh[key]
      document.originalDoc[key] = JSON.parse(JSON.stringify(fresh[key] ?? null))
    }
  }

  canCall() {
    return Boolean(callEnabled.value && this.doc.mobile_no)
  }

  // company_name is free text: a deal takes the organization of that name
  // when it exists, else creates one by that name
  async getDealDefaults() {
    const { name, company_name: company } = this.doc
    if (!company) return { contact: name }
    const isOrganization = await this.call('frappe.client.get_count', {
      doctype: 'CRM Organization',
      filters: { name: company },
    })
    return {
      contact: name,
      ...(isOrganization
        ? { organization: company }
        : { organization_name: company }),
    }
  }
}
