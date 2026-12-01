import DealsIcon from '@/components/Icons/DealsIcon.vue'
import PhoneIcon from '@/components/Icons/PhoneIcon.vue'
import { getAddressFieldProperties } from '@/composables/addressField'
import { callEnabled } from '@/composables/telephony'
import { useContactFields } from '@/composables/useContactFields'
import { useDocument } from '@/data/document'
import { globalStore } from '@/stores/global'
import { Button } from 'frappe-ui'
import { computed, h, markRaw } from 'vue'

// the header's Make Call, while calling is set up and the contact has a mobile no
const MakeCallAction = markRaw({
  inheritAttrs: false,
  props: ['doc'],
  setup: (props) => () =>
    callEnabled.value && props.doc?.mobile_no
      ? h(Button, {
          label: __('Make Call'),
          iconLeft: PhoneIcon,
          onClick: () => globalStore().makeCall(props.doc.mobile_no),
        })
      : null,
})

export class Contact {
  onRender() {
    this.header = [{ name: 'make-call', component: MakeCallAction }]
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
    const transformField = useContactFields(document)
    for (const fieldname of ['email_id', 'mobile_no']) {
      this.setFieldProperties(fieldname, {
        ...transformField({ fieldname }),
        options: computed(() => transformField({ fieldname }).options),
      })
    }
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
