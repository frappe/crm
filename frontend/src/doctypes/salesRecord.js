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
import { markRaw } from 'vue'

/**
 * What the Lead and Deal record scripts share, as page-script parts their
 * `export default` spreads. `record` is `{ doctype, ownerField,
 * getStatuses(), getFollowUpTitle(doc) }`: the statuses store's list of the
 * doctype's statuses, and the follow-up task's title. A New Lead or Deal
 * dialog runs the script of the record it creates, so its items hide there.
 */
export function getSalesRecordScript(record) {
  return {
    quickActions: getQuickActions(record),
    eventsTab: getEventsTab(record),
    nextStepSection: getNextStepSection(record),
    statusField: { onChange: (page, value) => askWhyLost(record, page, value) },
    afterSave: (page, changed) => reloadAfterSave(record, page, changed),
  }
}

/** Whether `status` is one of the record's Lost statuses. */
export function isLost(record, status) {
  const statuses = record.getStatuses().data || []
  return statuses.some((item) => item.name === status && item.type === 'Lost')
}

export function isNew(page) {
  return page.isNew
}

// A Lost status needs a reason, asked here and saved with the status; Cancel
// stops the change. The statuses load on the store's first use.
async function askWhyLost(record, page, status) {
  await record.getStatuses().list.promise
  if (!isLost(record, status) || hasLostReason(page.doc)) return
  const reason = await askLostReason()
  if (!reason) return false
  Object.assign(page.doc, reason)
}

// the server assigns the new owner on save, and adds or drops the side
// panel's Lost Reason section (add_or_remove_lost_reason_section_in_sidepanel)
function reloadAfterSave(record, page, changed) {
  if (changed.includes(record.ownerField)) {
    useDocument(record.doctype, page.doc.name).assignees.reload()
  }
  if (changed.includes('status')) {
    getCachedResource(['sidePanelSections', record.doctype])?.reload()
  }
}

// after Email, as Contact's Call; Follow up draws its own popover on a desktop.
// Schedule event opens the form the Events tab's rows open.
function getQuickActions(record) {
  return {
    call: {
      label: 'Call',
      icon: 'lucide-phone',
      hidden: (page) =>
        page.isNew || !(callEnabled.value && page.doc.mobile_no),
      run: (page) => globalStore().makeCall(page.doc.mobile_no),
    },
    website: {
      label: 'Website',
      icon: 'lucide-globe',
      hidden: (page) => page.isNew || !page.doc.website,
      run: (page) => openWebsite(page.doc.website),
    },
    followUp: {
      label: 'Follow up',
      icon: 'lucide-alarm-clock',
      hidden: isNew,
      component: markRaw(FollowUpQuickAction),
      props: (page) => ({ title: record.getFollowUpTitle(page.doc) }),
      run: (page) => followUp(record, page),
    },
    scheduleEvent: {
      label: 'Schedule event',
      shortLabel: 'Schedule',
      icon: 'lucide-calendar-plus',
      hidden: isNew,
      run: (page) => scheduleEvent(record, page),
    },
  }
}

// its + schedules one, as the Schedule event quick action does; the palette
// shows the two once, as their labels match
function getEventsTab(record) {
  return {
    label: 'Events',
    icon: 'lucide-calendar',
    hidden: isNew,
    component: markRaw(EventsTab),
    action: (page) => ({
      label: 'Schedule event',
      icon: 'lucide-calendar-plus',
      run: () => scheduleEvent(record, page),
    }),
  }
}

function scheduleEvent(record, page) {
  showComponentDialog(EventModal, {
    doctype: record.doctype,
    docname: page.doc.name,
  })
}

function getNextStepSection(record) {
  return {
    label: '',
    title: () => __('Next step'),
    phone: 'glance',
    component: markRaw(NextStepSection),
    glance: markRaw(NextStepGlance),
    // a phone keeps the row with no next step, to add one
    hidden: (page) =>
      page.isNew || !(page.isPhone || hasNextStep(record, page)),
    props: (page) => ({ followUpTitle: record.getFollowUpTitle(page.doc) }),
    commands: getNextStepCommands,
  }
}

// the bar and the palette's Follow up: a sheet on a phone, else the task form
function followUp(record, page) {
  const { doctype } = record
  const name = page.doc.name
  const title = record.getFollowUpTitle(page.doc)
  const fields = { doctype, docname: name, title }
  const reload = () => reloadRecordActivities(doctype, name)
  if (page.isPhone) {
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

function hasNextStep(record, page) {
  return Boolean(nextFollowUp(getRecordTasks(record.doctype, page.doc.name)))
}
