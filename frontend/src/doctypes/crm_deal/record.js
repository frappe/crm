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
import { canViewQuotations } from '@/composables/erpnext'
import { ACTIVITY_TABS } from '@/doctypes/salesActivities'
import { getSalesRecordScript, isNew } from '@/doctypes/salesRecord'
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
}

const sales = getSalesRecordScript(DEAL)

export default {
  header: {
    enrich: {
      component: EnrichAction,
      commands: getEnrichCommands,
      hidden: (page) => page.isNew || page.isPhone,
    },
  },
  quickActions: sales.quickActions,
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
  },
  order: {
    tabs: TAB_ORDER,
    // a phone's SLA row comes first, and its contacts are a tab
    panelSections: (page) =>
      page.isPhone
        ? ['sla', 'next_step']
        : ['next_step', 'sla', 'contacts_section'],
  },
  fields: { status: sales.statusField },
  afterSave: sales.afterSave,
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
