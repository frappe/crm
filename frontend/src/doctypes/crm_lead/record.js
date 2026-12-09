import { getWhatsAppTab } from '@/components/Activities/whatsAppTab'
import { EnrichAction, getEnrichCommands } from '@/components/enrichAction'
import ConvertToDealModal from '@/components/Modals/ConvertToDealModal.vue'
import ConvertToDealSheet from '@/components/Modals/ConvertToDealSheet.vue'
import { ACTIVITY_TABS } from '@/doctypes/salesActivities'
import { getSalesRecordScript, isLost, isNew } from '@/doctypes/salesRecord'
import { statusesStore } from '@/stores/statuses'
import { showComponentDialog } from '@/utils/componentDialogs'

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

function convertLabel(page) {
  if (page.doc.converted) return __('View deal')
  return page.isPhone ? __('Convert') : __('Convert to deal')
}

function isConvertBlocked(page) {
  return !page.doc.converted && isLost(LEAD, page.doc.status)
}

function showConvertDialog(page) {
  showComponentDialog(page.isPhone ? ConvertToDealSheet : ConvertToDealModal, {
    lead: page.doc,
  })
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
  header: {
    enrich: {
      component: EnrichAction,
      commands: getEnrichCommands,
      hidden: (page) => page.isNew || page.isPhone,
    },
    convert: {
      primary: true,
      label: convertLabel,
      disabled: isConvertBlocked,
      tooltip: (page) =>
        isConvertBlocked(page) ? __('Cannot convert a lost lead to deal') : '',
      hidden: isNew,
      run: (page) =>
        page.doc.converted ? openConvertedDeal(page) : showConvertDialog(page),
    },
  },
  quickActions: sales.quickActions,
  tabs: { events: sales.eventsTab, whatsapp: getWhatsAppTab() },
  activityTabs: ACTIVITY_TABS,
  panelSections: { next_step: sales.nextStepSection },
  order: {
    tabs: TAB_ORDER,
    // the next step leads a desktop's side panel; a phone's SLA row comes first
    panelSections: (page) =>
      page.isPhone ? ['sla', 'next_step'] : ['next_step', 'sla'],
  },
  fields: { status: sales.statusField },
  afterSave: sales.afterSave,
}
