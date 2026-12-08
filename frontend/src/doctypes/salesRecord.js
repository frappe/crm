import EventsTab from '@/components/Activities/EventsTab.vue'
import FollowUpQuickAction from '@/components/FollowUp/FollowUpQuickAction.vue'
import { openFollowUpSheet } from '@/components/FollowUp/followUpSheet'
import NextStepGlance from '@/components/FollowUp/NextStepGlance.vue'
import NextStepSection from '@/components/FollowUp/NextStepSection.vue'
import { getNextStepCommands } from '@/components/FollowUp/nextStepCommands'
import EventModal from '@/components/Modals/EventModal.vue'
import { openFollowUpForm, useAddFollowUp } from '@/composables/followUp'
import { askLostReason } from '@/composables/lostReason'
import { callEnabled } from '@/composables/telephony'
import { useDocument } from '@/data/document'
import { getRecordTasks, reloadRecordActivities } from '@/data/recordActivities'
import { globalStore } from '@/stores/global'
import { openWebsite } from '@/utils'
import { showComponentDialog } from '@/utils/componentDialogs'
import { hasLostReason } from '@/utils/lostReason'
import { nextFollowUp } from '@/utils/task'
import { getCachedResource } from 'frappe-ui'
import { computed, markRaw } from 'vue'

// CRMLead and CRMDeal.get_additional_activities add these rows to the timeline
export const ACTIVITY_TABS = ['calls', 'tasks', 'notes']

/**
 * What the Lead and Deal record scripts share. A subclass sets the static
 * `doctype`, `getStatuses()` (the statuses store's list of its statuses),
 * `getFollowUpTitle()` and a `<owner field>()` hook that sets
 * `isOwnerChanged`. Not exported from a record file: every function it
 * exports runs as a controller.
 */
export class SalesRecord {
  get recordDoctype() {
    return this.constructor.doctype
  }

  // A Lost status needs a reason, asked here and saved with the status.
  // Cancel puts the old status back, which stops the change. The statuses
  // load on the store's first use, which may be this hook.
  async status() {
    this.isStatusChanged = true
    await this.getStatuses().list.promise
    if (!this.isLost(this.value) || hasLostReason(this.doc)) return
    const reason = await askLostReason(this.recordDoctype)
    if (!reason) {
      this.doc.status = this.oldValue
      return
    }
    Object.assign(this.doc, reason)
  }

  // the server assigns the new owner on save, and adds or drops the side
  // panel's Lost Reason section (add_or_remove_lost_reason_section_in_sidepanel)
  onSave() {
    if (this.isOwnerChanged) {
      useDocument(this.recordDoctype, this.doc.name).assignees.reload()
    }
    if (this.isStatusChanged) {
      getCachedResource(['sidePanelSections', this.recordDoctype])?.reload()
    }
    this.isOwnerChanged = false
    this.isStatusChanged = false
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
        label: 'Schedule event',
        shortLabel: 'Schedule',
        icon: 'lucide-calendar-plus',
        run: () => this.scheduleEvent(),
      },
    ]
  }

  // its + schedules one, as the Schedule event quick action does; the palette
  // shows the two once, as their labels match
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
      doctype: this.recordDoctype,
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
      commands: getNextStepCommands,
    }
  }

  // the bar and the palette's Follow up: a sheet on a phone, else the task form
  followUp() {
    const doctype = this.recordDoctype
    const name = this.doc.name
    const fields = { doctype, docname: name, title: this.getFollowUpTitle() }
    const reload = () => reloadRecordActivities(doctype, name)
    if (this.isPhone.value) {
      openFollowUpSheet({ ...fields, onCreated: reload })
      return
    }
    const { recordCreated } = useAddFollowUp()
    openFollowUpForm({
      ...fields,
      afterInsert: () => {
        recordCreated(doctype)
        reload()
      },
    })
  }

  hasNextStep() {
    return Boolean(
      nextFollowUp(getRecordTasks(this.recordDoctype, this.doc.name)),
    )
  }

  isLost(status) {
    const statuses = this.getStatuses().data || []
    return statuses.some((item) => item.name === status && item.type === 'Lost')
  }
}
