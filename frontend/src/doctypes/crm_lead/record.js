import { getWhatsAppTab } from '@/components/Activities/whatsAppTab'
import { EnrichAction, getEnrichCommands } from '@/components/enrichAction'
import ConvertToDealModal from '@/components/Modals/ConvertToDealModal.vue'
import ConvertToDealSheet from '@/components/Modals/ConvertToDealSheet.vue'
import { ACTIVITY_TABS } from '@/doctypes/salesActivities'
import { SalesRecord } from '@/doctypes/salesRecord'
import { statusesStore } from '@/stores/statuses'
import { showComponentDialog } from '@/utils/componentDialogs'
import { computed } from 'vue'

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

export class CRMLead extends SalesRecord {
  static doctype = 'CRM Lead'

  onRender() {
    // a New Lead dialog runs the script of the record it creates
    if (!this.doc.name) return
    this.header = [
      !this.isPhone.value && {
        name: 'enrich',
        component: EnrichAction,
        commands: getEnrichCommands,
      },
      this.getConvertAction(),
    ]
    this.quickActions = this.getQuickActions()
    this.tabs = [this.getEventsTab(), getWhatsAppTab(this.router)]
    this.tabOrder = TAB_ORDER
    this.activityTabs = ACTIVITY_TABS
    this.panelSections = [this.getNextStepSection()]
    // the next step leads a desktop's side panel; a phone's SLA row comes first
    this.panelSectionOrder = this.isPhone.value
      ? ['sla', 'next_step']
      : ['next_step', 'sla']
  }

  // the server assigns the new owner when the lead saves
  lead_owner() {
    this.isOwnerChanged = true
  }

  // the page reads the computeds through its reactive settings, which unwrap them
  getConvertAction() {
    const isLost = computed(() => this.isLost(this.doc.status))
    return {
      name: 'convert',
      primary: true,
      label: computed(() =>
        this.isPhone.value ? __('Convert') : __('Convert to deal'),
      ),
      disabled: isLost,
      tooltip: computed(() =>
        isLost.value ? __('Cannot convert a lost lead to deal') : '',
      ),
      onClick: () =>
        showComponentDialog(
          this.isPhone.value ? ConvertToDealSheet : ConvertToDealModal,
          { lead: this.doc },
        ),
    }
  }

  getStatuses() {
    return statusesStore().leadStatuses
  }

  getFollowUpTitle() {
    const { lead_name, organization, name } = this.doc
    return __('Follow up with {0}', [lead_name || organization || name])
  }
}
