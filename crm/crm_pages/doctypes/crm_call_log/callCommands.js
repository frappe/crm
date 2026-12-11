import { openFollowUpForm } from '@/composables/followUp'
import { useCrmOnboarding } from '@/composables/onboarding'
import { defaultCallingMedium, useTelephony } from '@/composables/telephony'
import { useDocument } from '@/data/document'
import { globalStore } from '@/stores/global'
import { formatPhone } from '@/utils/callLog'
import { createInDialog } from '@/utils/recordDialog'
import { useTelemetry } from '@framework/ui/telemetry'
import { call, toast } from 'frappe-ui'
import { getCallMedium, getOtherNumber } from './callActions'

export const CREATE_LEAD =
  'crm.fcrm.doctype.crm_call_log.crm_call_log.create_lead_from_call_log'

/**
 * The call actions of callActions.js by name, for a list row's right-click:
 * `log` is the row, `open(doctype, name)` shows a record; `reload` runs once
 * a note, task or lead is linked to it. The record's header has the same
 * actions as named items (record.js).
 */
export function getCallCommands({ log, open, reload = () => {} }) {
  return {
    call_back: () => callBack(log),
    call_again: () => callBack(log),
    create_lead: () => createLead(log, open, reload),
    add_note: () => addNote(log, reload),
    add_task: () => addTask(log, reload),
    add_follow_up: () => addFollowUp(log, reload),
    download_recording: () => downloadRecording(log),
  }
}

/** Call the other party, through the call's own medium while it is set up (callActions.getCallMedium). */
export function callBack(log) {
  const { isEnabled } = useTelephony()
  const medium = getCallMedium(
    log.telephony_medium,
    (name) => isEnabled(name.toLowerCase()),
    defaultCallingMedium.value,
  )
  globalStore().makeCall(getOtherNumber(log), medium)
}

/**
 * Create a lead from the call with no form, link it, then open the lead (a
 * list row's Create Lead). An old-format script's `onCreateLead` runs first.
 */
export async function createLead(log, open, reload = () => {}) {
  const details = {}
  await runOnCreateLead(log, details)
  try {
    const lead = await call(CREATE_LEAD, {
      call_log: log.name,
      lead_details: details,
    })
    reload()
    open('CRM Lead', lead)
  } catch (error) {
    toast.error(
      __('Error creating lead: {0}', [error.messages?.[0] || error.message]),
    )
  }
}

/**
 * Run old-format CRM Call Log scripts' `onCreateLead(log, details, close)`,
 * which may change `details`, the new lead's values; each such script warns
 * once that the hook is deprecated.
 */
export async function runOnCreateLead(log, details) {
  const record = useDocument('CRM Call Log', log.name)
  const controllers = record
    .getControllers()
    .filter(
      (controller) => controller.onCreateLead || controller.on_create_lead,
    )
  if (!controllers.length) return
  controllers.forEach(warnOnCreateLead)
  await record.triggerOnCreateLead(log, details, () => {})
}

// one warning per script per session
const warned = new Set()

function warnOnCreateLead(controller) {
  const script = controller._scriptName || controller.constructor?.name
  if (warned.has(script)) return
  warned.add(script)
  console.warn(
    `CRM Script: "${script}" uses onCreateLead(log, details, close), which is deprecated. It keeps working; set header.create_lead's defaults or beforeRun in a CRM Call Log page script instead.`,
  )
}

/** Make a note from the call, linked to the call and its lead or deal. */
export function addNote(log, reload = () => {}) {
  addLinked(log, 'FCRM Note', reload)
}

/** Make a task from the call, linked to the call and its lead or deal. */
export function addTask(log, reload = () => {}) {
  addLinked(log, 'CRM Task', reload)
}

// a note or task made from a call belongs to the call's lead or deal, and to the call
function addLinked(log, doctype, reload) {
  const isNote = doctype === 'FCRM Note'
  createInDialog(doctype, getReferenceDefaults(log), async (doc) => {
    await linkToCall(log, doctype, doc)
    recordCreated(isNote ? 'note_created' : 'task_created', !isNote)
    reload()
  })
}

/** Make a follow-up task for an unanswered call, linked to the call. */
export function addFollowUp(log, reload = () => {}) {
  const reference = getReferenceDefaults(log)
  openFollowUpForm({
    doctype: reference.reference_doctype,
    docname: reference.reference_docname,
    title: __('Follow up with {0}', [getPartyName(log)]),
    afterInsert: async (task) => {
      await linkToCall(log, 'CRM Task', task)
      recordCreated('follow_up_created', true)
      reload()
    },
  })
}

function linkToCall(log, doctype, doc) {
  const isNote = doctype === 'FCRM Note'
  return call(
    `crm.integrations.api.${isNote ? 'add_note_to_call_log' : 'add_task_to_call_log'}`,
    { call_sid: log.name, [isNote ? 'note' : 'task']: doc },
  )
}

function recordCreated(event, isTask) {
  if (isTask) useCrmOnboarding().completeStep('create_first_task')
  useTelemetry().capture(event)
}

/** Save the recording as a file. */
export function downloadRecording(log) {
  const link = document.createElement('a')
  link.href = log.recording_url_path
  link.download = `${__('Call recording')} ${log.name}`
  link.click()
}

function getReferenceDefaults(log) {
  const reference = log.reference
  return reference
    ? {
        reference_doctype: reference.doctype,
        reference_docname: reference.name,
      }
    : {}
}

function getPartyName(log) {
  return log.contact?.full_name || formatPhone(getOtherNumber(log))
}
