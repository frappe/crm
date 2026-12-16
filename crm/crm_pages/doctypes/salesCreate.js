import { useCrmOnboarding } from '@/composables/onboarding'
import { sessionStore } from '@/stores/session'
import { statusesStore } from '@/stores/statuses'
import { useTelemetry } from '@framework/ui/telemetry'

// What New on the Leads and Deals lists shares: the starting values, the
// checks before the create, and the values as the server takes them.

/**
 * The starting values of a new lead or deal: 1-10 employees, the user as
 * its owner and the first status, unless where New was pressed gives them
 * (a kanban column's status, a linked tab's link).
 */
export function getSalesDefaults(page, values, { ownerField, statuses }) {
  return {
    no_of_employees: '1-10',
    [ownerField]: page.user?.name,
    status: statusesStore()[statuses].data?.[0]?.name,
    ...withoutEmpty(values),
  }
}

/** A mobile no or an email that cannot be one stops the create, at its field. */
export function checkContactValues(page, values) {
  if (values.mobile_no && isNaN(values.mobile_no.replace(/[-+() ]/g, '')))
    throw page.fields.setError(
      'mobile_no',
      __('Mobile number should be a number'),
    )
  if (values.email && !values.email.includes('@'))
    throw page.fields.setError('email', __('Invalid email address'))
}

/** The form's values as the server takes them: a website with its scheme, a revenue without separators. */
export function toServerValues(values) {
  const doc = { ...values }
  if (doc.website && !doc.website.startsWith('http'))
    doc.website = 'https://' + doc.website
  if (typeof doc.annual_revenue === 'string')
    doc.annual_revenue = doc.annual_revenue.replace(/,/g, '')
  return doc
}

/** After a lead is created: telemetry, the onboarding step, then the lead. */
export function afterLeadCreated(page, doc) {
  const { user } = sessionStore()
  useTelemetry().capture('lead_created')
  useCrmOnboarding().completeStep('create_first_lead', () => {
    localStorage.setItem('firstLead' + user, doc.name)
  })
  page.open('CRM Lead', doc.name)
}

/** After a deal is created: telemetry, then the deal. */
export function afterDealCreated(page, deal) {
  useTelemetry().capture('deal_created')
  page.open('CRM Deal', deal)
}

function withoutEmpty(values) {
  return Object.fromEntries(
    Object.entries(values || {}).filter(
      ([, value]) => value != null && value !== '',
    ),
  )
}
