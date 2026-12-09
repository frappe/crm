import { useDoctypeModal } from '@/composables/doctypeModal'
import { openFollowUpForm } from '@/composables/followUp'
import { useCrmOnboarding } from '@/composables/onboarding'
import { defaultCallingMedium, useTelephony } from '@/composables/telephony'
import { useDocument } from '@/data/document'
import { globalStore } from '@/stores/global'
import { formatPhone } from '@/utils/callLog'
import { useTelemetry } from '@framework/ui/telemetry'
import { call, toast } from 'frappe-ui'
import { getCallMedium, getOtherNumber } from './callActions'

const CALL_LOG = 'crm.fcrm.doctype.crm_call_log.crm_call_log'

/**
 * The call actions of callActions.js by name, for one call log: `log` is the
 * call as get_call_log returns it (or a list row, which has the same fields),
 * `open(doctype, name)` shows a record; `reload` runs once a note, task or lead
 * is linked to it.
 */
export function getCallCommands({ log, open, reload = () => {} }) {
  return {
    call_back: () => callBack(log),
    call_again: () => callBack(log),
    create_lead: () => createLead(log, open, reload),
    add_note: () => addLinked(log, 'FCRM Note', reload),
    add_task: () => addLinked(log, 'CRM Task', reload),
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

/** Create a lead from the call, link it, then open the lead. A Form Script's `onCreateLead` runs first. */
export async function createLead(log, open, reload = () => {}) {
  const details = {}
  const record = useDocument('CRM Call Log', log.name)
  await record.triggerOnCreateLead?.(log, details, () => {})
  try {
    const lead = await call(`${CALL_LOG}.create_lead_from_call_log`, {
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

// a note or task made from a call belongs to the call's lead or deal, and to the call
function addLinked(log, doctype, reload) {
  const isNote = doctype === 'FCRM Note'
  useDoctypeModal().showModal({
    doctype,
    title: isNote ? 'Note' : 'Task',
    defaults: getReferenceDefaults(log),
    callbacks: {
      afterInsert: async (doc) => {
        await linkToCall(log, doctype, doc)
        recordCreated(isNote ? 'note_created' : 'task_created', !isNote)
        reload()
      },
    },
  })
}

function addFollowUp(log, reload) {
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
