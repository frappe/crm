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
import { SalesRecord } from '@/doctypes/salesRecord'
import { statusesStore } from '@/stores/statuses'
import { showComponentDialog } from '@/utils/componentDialogs'
import { dealContactGroups } from '@/utils/fieldTransforms'
import { computed, markRaw } from 'vue'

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

export class CRMDeal extends SalesRecord {
  static doctype = 'CRM Deal'

  onRender() {
    if (!this.doc.name) return
    this.header = [
      !this.isPhone.value && {
        name: 'enrich',
        component: EnrichAction,
        commands: getEnrichCommands,
      },
    ]
    this.quickActions = this.getQuickActions()
    this.tabs = [
      this.getEventsTab(),
      getWhatsAppTab(this.router),
      this.getQuotationsTab(),
    ]
    this.tabOrder = TAB_ORDER
    this.activityTabs = ACTIVITY_TABS
    this.panelSections = [this.getNextStepSection(), this.getContactsSection()]
    // a phone's SLA row comes first, and its contacts are a tab
    this.panelSectionOrder = this.isPhone.value
      ? ['sla', 'next_step']
      : ['next_step', 'sla', 'contacts_section']
  }

  // the server assigns the new owner when the deal saves
  deal_owner() {
    this.isOwnerChanged = true
  }

  // in place of the Side Panel layout's Contacts section; on a phone a tab,
  // whose + adds a contact
  getContactsSection() {
    return {
      name: 'contacts_section',
      label: '',
      title: __('Contacts'),
      icon: 'lucide-users',
      component: markRaw(
        this.isPhone.value ? DealContactsPhone : DealContactsSection,
      ),
      count: computed(() => this.doc.contacts?.length || 0),
      action: {
        label: 'Add contact',
        icon: 'lucide-user-plus',
        run: () => this.addContact(),
      },
      commands: getDealContactCommands,
    }
  }

  addContact() {
    const { organization, name } = this.doc
    const { add, create, getPickerFilters } = useDealContacts(name)
    showComponentDialog(AddContactSheet, {
      groups: dealContactGroups(organization),
      filters: getPickerFilters(),
      onPick: add,
      onCreate: (fullName) => create(fullName, organization),
    })
  }

  // ERPNext's quotations made from the deal, for users who may read them
  getQuotationsTab() {
    return {
      name: 'Quotations',
      icon: 'lucide-file-text',
      component: markRaw(QuotationsList),
      condition: () => canViewQuotations.value,
      props: { deal: this.doc.name },
    }
  }

  getStatuses() {
    return statusesStore().dealStatuses
  }

  // the organization, else the primary contact, else the deal's title
  getFollowUpTitle() {
    const { organization, contacts = [], name } = this.doc
    const primary = contacts.find((row) => row.is_primary)
    return __('Follow up with {0}', [
      organization || primary?.full_name || name,
    ])
  }
}
