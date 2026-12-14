import { askFlow } from '@/components/FlowChat/askFlow'
import { shallowRef } from 'vue'

/**
 * A page script save Flow waits on in the palette, sent to its page's Page scripts dialog:
 * { doctype, callId, save }. Whether it still waits is the shared chat's approval to say.
 */
export const paletteSaveToOpen = shallowRef(null)

/** The dialog the record page has: Form scripts of its own doctype. */
export function canOpenInDialog(save, recordDoctype) {
  return Boolean(
    recordDoctype &&
      save?.doctype === recordDoctype &&
      (save.view || 'Form') === 'Form',
  )
}

export function openInDialog(callId, save) {
  paletteSaveToOpen.value = { doctype: save.doctype, callId, save }
}

/** The save sent to `doctype`'s dialog, once; null when there is none. */
export function takeSaveToOpen(doctype) {
  const sent = paletteSaveToOpen.value
  if (sent?.doctype !== doctype) return null
  paletteSaveToOpen.value = null
  return sent
}

/** True while the palette's approval waits on `callId`. */
export function isWaitingOn(callId, approval = askFlow.approval) {
  return Boolean(
    approval?.calls.some((call) => call.id === callId) &&
      !(callId in approval.answers),
  )
}

/** The name and enabled state the save writes; a row it does not switch keeps its state. */
export function getProposed(save, current) {
  return {
    name: save.new_name?.trim() || save.name || current.name,
    enabled: save.enabled ?? current.enabled,
  }
}

/** True when the user changed the name or the switch the draft proposed. */
export function isEdited(proposed, { name, enabled }) {
  return name.trim() !== proposed.name || enabled !== proposed.enabled
}

// Flow reads this as the call's result: the dialog saved the script, so Flow does not
export const SAVED_IN_DIALOG =
  'Do not save this or try again. I kept your draft in the Page scripts dialog with my own changes, and the dialog saved it.'

/**
 * The palette approval's answer for what the user did with the draft in the dialog: Keep
 * draft as Flow wrote it approves, and Flow's save runs; kept with changes, the dialog
 * saves and Flow gets a note in place of the call; Discard denies.
 */
export function getApprovalAnswer(action, edited = false) {
  if (action === 'discard') return 'Deny'
  return edited ? SAVED_IN_DIALOG : 'Approve'
}
