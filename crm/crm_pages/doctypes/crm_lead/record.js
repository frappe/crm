import { getWhatsAppTab } from '@/components/Activities/whatsAppTab'
import { EnrichAction, getEnrichCommands } from '@/components/enrichAction'
import { ACTIVITY_TABS } from '@pages/doctypes/salesActivities'
import {
  getSalesRecordScript,
  isLost,
  isNew,
} from '@pages/doctypes/salesRecord'
import {
  getDealValuesFromLead,
  loadConvertLayout,
  runOldConvertHook,
} from '@/composables/convertToDeal'
import { useCrmOnboarding } from '@/composables/onboarding'
import { sessionStore } from '@/stores/session'
import { statusesStore } from '@/stores/statuses'
import { useTelemetry } from '@framework/ui/telemetry'

// Activity first, then Emails and Details
const TAB_ORDER = [
  'activity',
  'emails',
  'details',
  'comments',
  'calls',
  'tasks',
  'notes',
  'attachments',
  'events',
  'whatsapp',
]

const LEAD = {
  doctype: 'CRM Lead',
  ownerField: 'lead_owner',
  getStatuses: () => statusesStore().leadStatuses,
  getFollowUpTitle: ({ lead_name, organization, name }) =>
    __('Follow up with {0}', [lead_name || organization || name]),
}

const sales = getSalesRecordScript(LEAD)

function isConvertBlocked(page) {
  return isLost(LEAD, page.doc.status)
}

// the convert opens the deal it made; a lead's first convert is an onboarding step
function afterConvert(page, deal) {
  const { user } = sessionStore()
  useCrmOnboarding().completeStep('convert_lead_to_deal', () => {
    localStorage.setItem('firstDeal' + user, deal)
  })
  useTelemetry().capture('convert_lead_to_deal')
  page.open('CRM Deal', deal)
}

async function openConvertedDeal(page) {
  const deal = await page.call('frappe.client.get_value', {
    doctype: 'CRM Deal',
    filters: { lead: page.doc.name },
    fieldname: 'name',
  })
  if (!deal?.name) return page.toast.error(__('No deal found for this lead'))
  page.open('CRM Deal', deal.name)
}

export default {
  onOpen() {
    loadConvertLayout()
  },
  header: {
    enrich: {
      component: EnrichAction,
      commands: getEnrichCommands,
      hidden: (page) => page.isNew || page.isPhone,
    },
    // a converted lead shows View deal in its place: the server refuses a second convert
    convert: {
      primary: true,
      label: (page) => (page.isPhone ? __('Convert') : __('Convert to deal')),
      disabled: isConvertBlocked,
      tooltip: (page) =>
        isConvertBlocked(page) ? __('Cannot convert a lost lead to deal') : '',
      hidden: (page) => isNew(page) || Boolean(page.doc.converted),
      dialogSize: 'xl',
      form: {
        doctype: 'CRM Deal',
        layout: 'Required Fields',
        title: 'Convert to deal',
        submitLabel: 'Convert',
        existing: ['organization', 'contact'],
      },
      defaults: (page) => getDealValuesFromLead(page.doc),
      beforeRun: (page, values) => runOldConvertHook(page.doc, values),
      run: 'crm.api.lead.convert_to_deal',
      args: (page, { organization, contact, ...deal }) => ({
        lead: page.doc.name,
        deal,
        existing_organization: organization,
        existing_contact: contact,
      }),
      afterRun: afterConvert,
    },
    view_deal: {
      primary: true,
      label: () => __('View deal'),
      hidden: (page) => isNew(page) || !page.doc.converted,
      run: openConvertedDeal,
    },
  },
  // named one by one, so the server's checker knows them and a site script may
  // hide or order them
  quickActions: {
    call: sales.quickActions.call,
    website: sales.quickActions.website,
    followUp: sales.quickActions.followUp,
    scheduleEvent: sales.quickActions.scheduleEvent,
  },
  tabs: { events: sales.eventsTab, whatsapp: getWhatsAppTab() },
  activityTabs: ACTIVITY_TABS,
  panelSections: {
    next_step: sales.nextStepSection,
    lost_reason_section: sales.lostReasonSection,
  },
  order: {
    tabs: TAB_ORDER,
    // the SLA leads the side panel, and a phone's glance rows
    panelSections: ['sla', 'next_step'],
  },
  fields: sales.fields,
  afterSave: sales.afterSave,
}
