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
import { getMeta } from '@/stores/meta'
import { openWebsite } from '@/utils'
import { showComponentDialog } from '@/utils/componentDialogs'
import { hasLostReason } from '@/utils/lostReason'
import { nextFollowUp } from '@/utils/task'
import { frappeRequest } from 'frappe-ui'
import { markRaw } from 'vue'

/**
 * What the Lead and Deal record scripts share, as page-script parts their
 * `export default` spreads. `record` is `{ doctype, ownerField,
 * getStatuses(), getFollowUpTitle(doc), onStatusChange?(page, status) }`:
 * the statuses store's list of the doctype's statuses, the follow-up task's
 * title, and what a status change does once it is not cancelled. A New Lead
 * or Deal dialog runs the script of the record it creates, so its items hide
 * there.
 */
export function getSalesRecordScript(record) {
  return {
    quickActions: getQuickActions(record),
    eventsTab: getEventsTab(record),
    nextStepSection: getNextStepSection(record),
    lostReasonSection: getLostReasonSection(record),
    fields: {
      status: { onChange: (page, value) => changeStatus(record, page, value) },
      ...getProductFields(record),
    },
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

async function changeStatus(record, page, status) {
  if ((await askWhyLost(record, page, status)) === false) return false
  await record.onStatusChange?.(page, status)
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

// Product amounts and totals while the products are edited, by the rule the
// server applies on save (crm_products.py set_amounts, set_product_totals),
// and a picked product's name and rate.
function getProductFields(record) {
  return {
    products: {
      onRowAdd: setRowAndTotals,
      onRowRemove: (page) => setProductTotals(page),
    },
    'products.qty': { onChange: setRowAndTotals },
    'products.rate': { onChange: setRowAndTotals },
    'products.discount_percentage': { onChange: setRowAndTotals },
    'products.product_code': {
      onChange: (page, row, productCode) =>
        setProductRate(record, page, row, productCode),
    },
  }
}

async function setProductRate(record, page, row, productCode) {
  const details = await frappeRequest({
    url: '/api/method/crm.api.deal.get_product_rate_details',
    method: 'GET',
    params: {
      product_code: productCode,
      ...(record.doctype === 'CRM Deal' && { deal: page.doc.name }),
    },
  })
  // a later pick replaced this product while the call ran
  if (!details || !row || row.product_code !== productCode) return
  row.product_name = details.product_name
  row.rate = details.rate ?? 0
  setRowAndTotals(page, row)
}

function setRowAndTotals(page, row) {
  if (row) setProductAmounts(row)
  setProductTotals(page)
}

function setProductAmounts(row) {
  row.amount = (row.qty || 0) * (row.rate || 0)
  row.discount_amount = ((row.discount_percentage || 0) / 100) * row.amount
  row.net_amount = row.amount - row.discount_amount
}

function setProductTotals(page) {
  const rows = page.rows('products')
  const sum = (field) =>
    rows.reduce((total, row) => total + (row[field] || 0), 0)
  page.doc.total = sum('amount')
  page.doc.net_total = sum('net_amount')
}

// the server assigns the new owner on save
function reloadAfterSave(record, page, changed) {
  if (changed.includes(record.ownerField)) {
    useDocument(record.doctype, page.doc.name).assignees.reload()
  }
}

// The Side Panel layout's Lost Reason section, on a Lost record only. The
// status type is not on the doc, so a layout condition cannot say it; and
// `hidden` on a field section is the fields block's, so it is `shown`.
function getLostReasonSection(record) {
  return { shown: (page) => isLost(record, page.doc.status) }
}

// after Email, as Contact's Call; Follow up draws its own popover on a desktop.
// Schedule event opens the form the Events tab's rows open.
function getQuickActions(record) {
  // a masked value is a placeholder such as +91XXXXXX, which no call or link can use
  let metas
  const isMasked = (fieldname) => {
    metas ||= getMeta(record.doctype).doctypesMeta
    return Boolean(metas[record.doctype]?.masked_fields?.includes(fieldname))
  }
  return {
    call: {
      label: 'Call',
      icon: 'lucide-phone',
      hidden: (page) =>
        page.isNew ||
        isMasked('mobile_no') ||
        !(callEnabled.value && page.doc.mobile_no),
      run: (page) => globalStore().makeCall(page.doc.mobile_no),
    },
    website: {
      label: 'Website',
      icon: 'lucide-globe',
      hidden: (page) => page.isNew || isMasked('website') || !page.doc.website,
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
    record: page.doc,
    onEmailOpened: () => page.tabs.activate('activity'),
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
