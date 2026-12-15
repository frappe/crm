import QuotationsList from '@/components/Activities/QuotationsList.vue'
import { getWhatsAppTab } from '@/components/Activities/whatsAppTab'
import AddContactSheet from '@/components/Contacts/AddContactSheet.vue'
import DealContactsPhone from '@/components/Contacts/DealContactsPhone.vue'
import DealContactsSection from '@/components/Contacts/DealContactsSection.vue'
import { EnrichAction, getEnrichCommands } from '@/components/enrichAction'
import {
  getDealContactCommands,
  useDealContacts,
} from '@/composables/dealContacts'
import { canCreateQuotations, canViewQuotations } from '@/composables/erpnext'
import { ACTIVITY_TABS } from '@pages/doctypes/salesActivities'
import { getSalesRecordScript, isNew } from '@pages/doctypes/salesRecord'
import { getSettings } from '@/stores/settings'
import { statusesStore } from '@/stores/statuses'
import { showComponentDialog } from '@/utils/componentDialogs'
import { dealContactGroups } from '@/utils/fieldTransforms'
import { markRaw } from 'vue'

// Activity first, then a phone's Contacts, Emails and Details
const TAB_ORDER = [
  'activity',
  'contacts_section',
  'emails',
  'details',
  'comments',
  'calls',
  'tasks',
  'notes',
  'attachments',
  'events',
  'whatsapp',
  'quotations',
]

const ERPNEXT_API = 'crm.api.integrations.erpnext'

const DEAL = {
  doctype: 'CRM Deal',
  ownerField: 'deal_owner',
  getStatuses: () => statusesStore().dealStatuses,
  // the organization, else the primary contact, else the deal's title
  getFollowUpTitle: ({ organization, contacts = [], name }) => {
    const primary = contacts.find((row) => row.is_primary)
    return __('Follow up with {0}', [
      organization || primary?.full_name || name,
    ])
  },
  onStatusChange: setProbability,
}

const sales = getSalesRecordScript(DEAL)

export default {
  header: {
    enrich: {
      component: EnrichAction,
      commands: getEnrichCommands,
      hidden: (page) => page.isNew || page.isPhone,
    },
    create_quotation: {
      label: () => __('Create Quotation'),
      hidden: (page) => page.isNew || !canCreateQuotations.value,
      run: createQuotation,
    },
    view_customer: {
      label: () => __('View Customer'),
      hidden: (page) => page.isNew || !page.state.customerUrl,
      run: (page) => page.openUrl(page.state.customerUrl),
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
  tabs: {
    events: sales.eventsTab,
    whatsapp: getWhatsAppTab(),
    // ERPNext's quotations made from the deal, for users who may read them
    quotations: {
      label: 'Quotations',
      icon: 'lucide-file-text',
      component: markRaw(QuotationsList),
      hidden: (page) => page.isNew || !canViewQuotations.value,
      props: (page) => ({ deal: page.doc.name }),
    },
  },
  activityTabs: ACTIVITY_TABS,
  panelSections: {
    next_step: sales.nextStepSection,
    // in place of the Side Panel layout's Contacts section; on a phone a tab,
    // whose + adds a contact
    contacts_section: {
      label: '',
      title: () => __('Contacts'),
      icon: 'lucide-users',
      hidden: isNew,
      component: (page) =>
        markRaw(page.isPhone ? DealContactsPhone : DealContactsSection),
      count: (page) => page.doc.contacts?.length || 0,
      action: (page) => ({
        label: 'Add contact',
        icon: 'lucide-user-plus',
        run: () => addContact(page),
      }),
      commands: getDealContactCommands,
    },
    lost_reason_section: sales.lostReasonSection,
  },
  order: {
    tabs: TAB_ORDER,
    // the SLA leads the side panel; a phone's contacts are a tab
    panelSections: (page) =>
      page.isPhone
        ? ['sla', 'next_step']
        : ['sla', 'next_step', 'contacts_section'],
  },
  fields: sales.fields,
  onOpen: setCustomerUrl,
  afterSave: sales.afterSave,
}

// with forecasting on, a new status brings its probability
async function setProbability(page, status) {
  if (!getSettings()._settings.doc?.enable_forecasting) return
  const dealStatus = await page.call('frappe.client.get_value', {
    doctype: 'CRM Deal Status',
    fieldname: 'probability',
    filters: { name: status },
  })
  if (dealStatus) page.doc.probability = dealStatus.probability ?? 0
}

// the ERPNext customer made from the deal, for View Customer
async function setCustomerUrl(page) {
  if (page.isNew) return
  const enabled = await page.call('frappe.client.get_single_value', {
    doctype: 'ERPNext CRM Settings',
    field: 'enabled',
  })
  if (!enabled) return
  try {
    page.state.customerUrl = await page.call(
      `${ERPNEXT_API}.get_customer_link`,
      { crm_deal: page.doc.name },
    )
  } catch (error) {
    page.toast.error(
      error?.messages?.[0] ||
        __(
          'Error while fetching customer link from ERPNext. Check error log in ERPNext for more details',
        ),
    )
  }
}

async function createQuotation(page) {
  try {
    const url = await page.call(`${ERPNEXT_API}.get_quotation_url`, {
      crm_deal: page.doc.name,
      organization: page.doc.organization,
    })
    if (url) page.openUrl(url)
    else page.toast.error(__('Error while creating quotation in ERPNext'))
  } catch (error) {
    page.toast.error(
      error?.messages?.[0] ||
        __(
          'Error while creating quotation in ERPNext. Check error log in ERPNext for more details',
        ),
    )
  }
}

function addContact(page) {
  const { organization, name } = page.doc
  const { add, create, getPickerFilters } = useDealContacts(name)
  showComponentDialog(AddContactSheet, {
    groups: dealContactGroups(organization),
    filters: getPickerFilters(),
    onPick: add,
    onCreate: (fullName) => create(fullName, organization),
  })
}
