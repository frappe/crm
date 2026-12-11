import DealsIcon from '@/components/Icons/DealsIcon.vue'
import { getAddressFieldItem } from '@/composables/addressField'
import { callEnabled } from '@/composables/telephony'
import { useContactFields } from '@/composables/useContactFields'
import { useDocument } from '@/data/document'
import { createInDialog } from '@/utils/recordDialog'
import { useTelemetry } from '@framework/ui/telemetry'
import { globalStore } from '@/stores/global'
import { markRaw } from 'vue'

// what a change to the contact's emails or phones changes on the record
const CONTACT_VALUES = ['email_ids', 'phone_nos', 'email_id', 'mobile_no']

// The New Contact form (list.js create) runs the script of the record it
// creates, which has no name yet: there the email and mobile no are typed in
// (list.js saves them as the first ones), and a new address is the form's.
export default {
  // after Email in the panel's quick actions and the phone's bar
  quickActions: {
    call: {
      label: 'Call',
      icon: 'lucide-phone',
      hidden: (page) =>
        page.isNew || !(callEnabled.value && page.doc.mobile_no),
      run: (page) => globalStore().makeCall(page.doc.mobile_no),
    },
  },
  tabs: {
    deals: {
      label: 'Deals',
      icon: markRaw(DealsIcon),
      hidden: (page) => page.isNew,
      // a deal lists its contacts in its CRM Contacts table
      linkedList: (page) => ({
        doctype: 'CRM Deal',
        childDoctype: 'CRM Contacts',
        fieldname: 'contact',
        label: 'Deal',
        defaults: () => getDealDefaults(page),
      }),
    },
    connections: { hidden: true },
  },
  order: {
    tabs: ['deals'],
    // details_section is the Details section of Contact's Side Panel layout
    panelSections: ['details_section', 'connections'],
  },
  fields: {
    // Email and mobile no pick the primary of the contact's emails and
    // phones, and add, edit and remove them
    email_id: getContactField('email_id'),
    mobile_no: {
      ...getContactField('mobile_no'),
      label: onRecord(() => 'Mobile Number'),
      placeholder: onRecord(() => __('Add Mobile Number...')),
    },
    first_name: { reqd: (page) => (page.isNew ? 1 : undefined) },
    company_name: {
      label: onRecord(() => 'Organization'),
      placeholder: onRecord(() => __('Add Organization...')),
    },
    address: {
      ...forRecord(getAddressFieldItem('Contact')),
      create: (page) =>
        page.isNew
          ? () =>
              createInDialog('Address', {}, (address) => {
                useTelemetry().capture('address_created')
                page.doc.address = address.name
              })
          : getAddressFieldItem('Contact').create(page),
    },
  },
}

// a property of the saved contact; none in the New Contact dialog
function onRecord(getValue) {
  return (page) => (page.isNew ? undefined : getValue(page))
}

function forRecord(item) {
  return Object.fromEntries(
    Object.entries(item).map(([name, value]) => [name, onRecord(value)]),
  )
}

// each property of the field as useContactFields makes it for the contact
function getContactField(fieldname) {
  const get = (property) =>
    onRecord((page) => getContactFields(page)({ fieldname })[property])
  return {
    read_only: (page) => (page.isNew ? 0 : get('read_only')(page)),
    fieldtype: get('fieldtype'),
    itemPlaceholder: get('itemPlaceholder'),
    validate: get('validate'),
    options: get('options'),
    onCreate: get('onCreate'),
  }
}

// one transform per contact page; each change reloads the contact, which would
// drop unsaved edits, so a dirty contact takes only the new emails and phones
const contactFields = new WeakMap()

function getContactFields(page) {
  if (!contactFields.has(page)) {
    const { document } = useDocument('Contact', page.doc.name)
    const contact = {
      get doc() {
        return document.doc
      },
      reload: () =>
        document.isDirty
          ? refreshContactValues(page, document)
          : document.reload(),
    }
    contactFields.set(page, useContactFields(contact))
  }
  return contactFields.get(page)
}

// only the emails, phones and modified come in; the user's edits stay
async function refreshContactValues(page, document) {
  const fresh = await page.call('frappe.client.get', {
    doctype: 'Contact',
    name: page.doc.name,
  })
  for (const key of [...CONTACT_VALUES, 'modified']) {
    document.doc[key] = fresh[key]
    document.originalDoc[key] = JSON.parse(JSON.stringify(fresh[key] ?? null))
  }
}

// company_name is free text: a deal takes the organization of that name
// when it exists, else creates one by that name
async function getDealDefaults(page) {
  const { name, company_name: company } = page.doc
  if (!company) return { contact: name }
  const isOrganization = await page.call('frappe.client.get_count', {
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
