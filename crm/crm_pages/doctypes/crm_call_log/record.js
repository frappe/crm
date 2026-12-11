import CallSummary from '@pages/doctypes/crm_call_log/CallSummary.vue'
import { callEnabled } from '@/composables/telephony'
import { useDocument } from '@/data/document'
import { getRecordBodyData, reloadRecordBody } from '@/data/recordBodyData'
import { statusesStore } from '@/stores/statuses'
import { markRaw } from 'vue'
import { getCallActions, getOtherNumber } from './callActions'
import {
  addFollowUp,
  addNote,
  addTask,
  callBack,
  downloadRecording,
  isRowAction,
  runOnCreateLead,
} from './callCommands'
import { getSummaryShape } from './callColumns'

const CALL_LOG = 'CRM Call Log'

// Create Lead from a call, on the record's header and a list row (list.js):
// one declaration, so both open the same form. A hook gets (page, values) on
// the record and (page, row, values) on a row; the call is the row or page.doc.
const CREATE_LEAD = {
  label: () => __('Create Lead'),
  icon: 'lucide-user-plus',
  hidden: (page, ...args) => {
    // the lead statuses load with the action, for the form's first status
    statusesStore()
    return args.length
      ? !isRowAction(args[0], 'create_lead')
      : !isShown(page, 'create_lead')
  },
  // its heading is the label: a form's title is read once, before translations load
  // as wide as Leads' own New, so Quick Entry keeps its columns
  dialogSize: '3xl',
  form: { doctype: 'CRM Lead', layout: 'Quick Entry' },
  // the first lead status, as Create Lead's own dialog sets
  defaults: (page, ...args) => ({
    mobile_no: getOtherNumber(getCall(page, args)),
    lead_owner: page.user.name,
    status: statusesStore().leadStatuses.data?.[0]?.name,
  }),
  // an old-format script's onCreateLead(log, details, close) still runs
  beforeRun: (page, ...args) =>
    runOnCreateLead(getLog(page, args), args.at(-1)),
  // a literal, so the checker and the script context read the method
  run: 'crm.fcrm.doctype.crm_call_log.crm_call_log.create_lead_from_call_log',
  args: (page, ...args) => ({
    call_log: getCall(page, args).name,
    lead_details: args.at(-1),
  }),
  // a list reloads itself after the run; a record's summary shows the new link
  afterRun: (page, ...args) => {
    if (args.length === 1) reloadRecordBody(CALL_LOG, page.doc.name)
    page.open('CRM Lead', args.at(-1))
  },
}

export { CREATE_LEAD }

// A call log opens on its summary: who spoke, the recording and what the call
// led to. Its header holds the call's actions, named so a site script may
// hide, relabel or order them; `body.header` says where each draws beside the
// summary, as before they had names. Edit Call Log shows the fields.
export default {
  header: {
    call_back: {
      label: () => __('Call back'),
      icon: 'lucide-phone',
      hidden: (page) => !isShown(page, 'call_back'),
      // a missed call is waiting on the user: its call back is the solid button
      primary: (page) => Boolean(getActions(page).primary?.solid),
      run: (page) => callBack(page.doc),
    },
    call_again: {
      label: () => __('Call again'),
      icon: 'lucide-phone',
      hidden: (page) => !isShown(page, 'call_again'),
      run: (page) => callBack(page.doc),
    },
    create_lead: CREATE_LEAD,
    add_note: {
      label: () => __('Add Note'),
      icon: 'lucide-notebook-pen',
      hidden: (page) => !isShown(page, 'add_note'),
      run: (page) => addNote(getLog(page), reloadBody(page)),
    },
    add_task: {
      label: () => __('Add Task'),
      icon: 'lucide-square-check',
      hidden: (page) => !isShown(page, 'add_task'),
      run: (page) => addTask(getLog(page), reloadBody(page)),
    },
    add_follow_up: {
      label: () => __('Add follow-up task'),
      icon: 'lucide-calendar-clock',
      hidden: (page) => !isShown(page, 'add_follow_up'),
      run: (page) => addFollowUp(getLog(page), reloadBody(page)),
    },
    download_recording: {
      label: () => __('Download recording'),
      icon: 'lucide-download',
      hidden: (page) => !isShown(page, 'download_recording'),
      run: (page) => downloadRecording(getLog(page)),
    },
  },
  body: {
    component: markRaw(CallSummary),
    // a list row has the other party (`_contact`), so the people draw at once
    data: {
      url: 'crm.fcrm.doctype.crm_call_log.crm_call_log.get_call_log',
      params: (name) => ({ name }),
      seed: (row) => ('_contact' in row ? { contact: row._contact } : null),
    },
    // the main button, the buttons beside it and the ⋯ items (utils/recordBody)
    header: {
      primary: ['call_back', 'call_again'],
      buttons: ['create_lead'],
      menu: ['add_note', 'add_task', 'add_follow_up', 'download_recording'],
    },
  },
}

// what callActions.js offers this call, by its type, status and links
function getActions(page) {
  const { permissions } = useDocument(CALL_LOG, page.doc.name)
  return getCallActions({
    call: {
      type: page.doc.type,
      status: page.doc.status,
      hasRecording: Boolean(page.doc.recording_url),
    },
    isLinked: getSummaryShape(page.doc).isLinked,
    canCall: callEnabled.value,
    canWrite: Boolean(permissions.data?.permissions?.write),
  })
}

function isShown(page, name) {
  const { primary, buttons, menu } = getActions(page)
  return [primary, ...buttons, ...menu].some((action) => action?.name === name)
}

// a hook's call: a row action's row, else the record
function getCall(page, args) {
  return args.length > 1 ? args[0] : page.doc
}

// get_call_log's answer with the record: the other party, its lead or deal,
// the recording; a row is the list's call as it is
function getLog(page, args = []) {
  if (args.length > 1) return args[0]
  return { ...getRecordBodyData(CALL_LOG, page.doc.name), ...page.doc }
}

function reloadBody(page) {
  return () => reloadRecordBody(CALL_LOG, page.doc.name)
}
