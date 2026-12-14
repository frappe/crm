import { organizationsStore } from '@/stores/organizations'
import { useTelemetry } from '@framework/ui/telemetry'
import { Avatar } from 'frappe-ui'
import { h, markRaw } from 'vue'

// the organization with its logo, as the Contacts page showed it
const OrganizationCell = markRaw({
  props: ['value'],
  setup: (props) => () =>
    props.value
      ? h('div', { class: 'flex min-w-0 items-center gap-2' }, [
          h(Avatar, {
            image: organizationsStore().getOrganization(props.value)
              ?.organization_logo,
            label: props.value,
            size: 'sm',
          }),
          h('span', { class: 'truncate text-base' }, props.value),
        ])
      : null,
})

// a create opened with values (a linked tab's link, a deal's new contact)
// stays where it was; one from the Contacts page opens the contact
let opensContact = true

export default {
  columns: { company_name: { component: OrganizationCell } },
  create: {
    dialogSize: 'xl',
    form: { doctype: 'Contact', layout: 'Quick Entry', title: 'New Contact' },
    defaults: (page, values) => {
      opensContact = !Object.keys(values).length
      return {}
    },
    beforeRun: checkContactValues,
    run: 'frappe.client.insert',
    args: (page, values) => ({ doc: toContactDoc(values) }),
    afterRun: (page, doc) => {
      useTelemetry().capture('contact_created')
      if (opensContact) page.open('Contact', doc.name)
    },
  },
}

function checkContactValues(page, values) {
  if (values.email_id && !values.email_id.includes('@'))
    throw page.fields.setError('email_id', __('Invalid Email Address'))
  if (values.mobile_no && isNaN(values.mobile_no.replace(/[-+() ]/g, '')))
    throw page.fields.setError(
      'mobile_no',
      __('Mobile number should be a number'),
    )
}

// the email and mobile no are saved as the contact's first ones
function toContactDoc({ email_id, mobile_no, ...values }) {
  const doc = { doctype: 'Contact', ...values }
  if (email_id) doc.email_ids = [{ email_id, is_primary: 1 }]
  if (mobile_no) doc.phone_nos = [{ phone: mobile_no, is_primary_mobile_no: 1 }]
  return doc
}
