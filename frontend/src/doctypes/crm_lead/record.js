import EventsTab from '@/components/Activities/EventsTab.vue'
import { getWhatsAppTab } from '@/components/Activities/whatsAppTab'
import { EnrichAction } from '@/components/enrichAction'
import FollowUpQuickAction from '@/components/FollowUp/FollowUpQuickAction.vue'
import { openFollowUpSheet } from '@/components/FollowUp/followUpSheet'
import NextStepGlance from '@/components/FollowUp/NextStepGlance.vue'
import NextStepSection from '@/components/FollowUp/NextStepSection.vue'
import ConvertToDealModal from '@/components/Modals/ConvertToDealModal.vue'
import ConvertToDealSheet from '@/components/Modals/ConvertToDealSheet.vue'
import EventModal from '@/components/Modals/EventModal.vue'
import { openFollowUpForm, useAddFollowUp } from '@/composables/followUp'
import { askLostReason } from '@/composables/lostReason'
import { callEnabled } from '@/composables/telephony'
import { useDocument } from '@/data/document'
import { getRecordTasks, reloadRecordActivities } from '@/data/recordActivities'
import { globalStore } from '@/stores/global'
import { statusesStore } from '@/stores/statuses'
import { openWebsite } from '@/utils'
import { showComponentDialog } from '@/utils/componentDialogs'
import { hasLostReason } from '@/utils/lostReason'
import { nextFollowUp } from '@/utils/task'
import { getCachedResource } from 'frappe-ui'
import { computed, markRaw } from 'vue'

// Activity first; Details, not listed, ends a desktop's tabs
// CRMLead.get_additional_activities adds these rows to the lead's timeline
const ACTIVITY_TABS = ['calls', 'tasks', 'notes']

const TAB_ORDER = [
  'activity',
  'emails',
  'comments',
  'calls',
  'tasks',
  'notes',
  'attachments',
  'events',
  'whatsapp',
]

export class CRMLead {
  onRender() {
    // a New Lead dialog runs the script of the record it creates
    if (!this.doc.name) return
    this.header = [
      !this.isPhone.value && { name: 'enrich', component: EnrichAction },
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

  // A Lost status needs a reason, asked here and saved with the status.
  // Cancel puts the old status back, which stops the change.
  async status() {
    this.isStatusChanged = true
    if (!this.isLost(this.value) || hasLostReason(this.doc)) return
    const reason = await askLostReason('CRM Lead')
    if (!reason) {
      this.doc.status = this.oldValue
      return
    }
    Object.assign(this.doc, reason)
  }

  // the server assigns the new owner when the lead saves
  lead_owner() {
    this.isOwnerChanged = true
  }

  // the save also adds or drops the side panel's Lost Reason section
  // (add_or_remove_lost_reason_section_in_sidepanel)
  onSave() {
    if (this.isOwnerChanged) {
      useDocument('CRM Lead', this.doc.name).assignees.reload()
    }
    if (this.isStatusChanged) {
      getCachedResource(['sidePanelSections', 'CRM Lead'])?.reload()
    }
    this.isOwnerChanged = false
    this.isStatusChanged = false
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

  // after Email, as Contact's Call; Follow up draws its own popover on a desktop.
  // Schedule event opens the form the Events tab's rows open.
  getQuickActions() {
    return [
      {
        key: 'call',
        label: 'Call',
        icon: 'lucide-phone',
        condition: () => Boolean(callEnabled.value && this.doc.mobile_no),
        run: () => globalStore().makeCall(this.doc.mobile_no),
      },
      {
        key: 'website',
        label: 'Website',
        icon: 'lucide-globe',
        condition: () => Boolean(this.doc.website),
        run: () => openWebsite(this.doc.website),
      },
      {
        key: 'followUp',
        label: 'Follow up',
        icon: 'lucide-alarm-clock',
        component: markRaw(FollowUpQuickAction),
        props: { title: computed(() => this.getFollowUpTitle()) },
        run: () => this.followUp(),
      },
      {
        key: 'scheduleEvent',
        // one line in a phone's foot bar
        label: this.isPhone.value ? 'Schedule' : 'Schedule event',
        icon: 'lucide-calendar-plus',
        run: () => this.scheduleEvent(),
      },
    ]
  }

  // its + schedules one, as the Schedule event quick action does
  getEventsTab() {
    return {
      name: 'Events',
      icon: 'lucide-calendar',
      component: markRaw(EventsTab),
      action: {
        label: 'Schedule event',
        icon: 'lucide-calendar-plus',
        run: () => this.scheduleEvent(),
      },
    }
  }

  scheduleEvent() {
    showComponentDialog(EventModal, {
      doctype: 'CRM Lead',
      docname: this.doc.name,
    })
  }

  getNextStepSection() {
    return {
      name: 'next_step',
      label: '',
      title: __('Next step'),
      phone: 'glance',
      component: markRaw(NextStepSection),
      glance: markRaw(NextStepGlance),
      // a phone keeps the row with no next step, to add one
      condition: () => this.isPhone.value || this.hasNextStep(),
      props: { followUpTitle: computed(() => this.getFollowUpTitle()) },
    }
  }

  // the bar and the palette's Follow up: a sheet on a phone, else the task form
  followUp() {
    const name = this.doc.name
    const fields = {
      doctype: 'CRM Lead',
      docname: name,
      title: this.getFollowUpTitle(),
    }
    const reload = () => reloadRecordActivities('CRM Lead', name)
    if (this.isPhone.value) {
      openFollowUpSheet({ ...fields, onCreated: reload })
      return
    }
    const { recordCreated } = useAddFollowUp()
    openFollowUpForm({
      ...fields,
      afterInsert: () => {
        recordCreated('CRM Lead')
        reload()
      },
    })
  }

  hasNextStep() {
    return Boolean(nextFollowUp(getRecordTasks('CRM Lead', this.doc.name)))
  }

  isLost(status) {
    return (
      Boolean(status) && statusesStore().getLeadStatus(status)?.type === 'Lost'
    )
  }

  getFollowUpTitle() {
    const { lead_name, organization, name } = this.doc
    return __('Follow up with {0}', [lead_name || organization || name])
  }
}
