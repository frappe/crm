// What a call log offers, by its type and status: the record dialog's main
// button, the buttons next to it and its ⋯ items, and the list row's right-click.
// Each action is a named command; callCommands.js runs it.

// a call that ended without anyone talking; any other status but Completed is still going
const UNANSWERED = ['No Answer', 'Busy', 'Failed', 'Canceled']
export const CALL_MEDIUMS = ['Twilio', 'Exotel']

/**
 * `call`: the call log's `type`, `status` and whether it `hasRecording`.
 * `isLinked`: it belongs to a lead or deal. `canCall`: Twilio or Exotel is set
 * up. `canWrite`: the user may change the call log, which linking a note, task
 * or lead does.
 *
 * Returns `{ primary, buttons, menu }`: one main button or null, the buttons
 * beside it, and the ⋯ items, each `{ name, label, icon }` (a main button also
 * has `solid`).
 */
export function getCallActions({ call, isLinked, canCall, canWrite }) {
  const primary = canCall ? getCallBack(call) : null
  const canCreateLead = canWrite && !isLinked
  const menu = [
    canWrite && action('add_note'),
    canWrite && action('add_task'),
    canWrite && isFollowUpCall(call) && action('add_follow_up'),
    call.hasRecording && action('download_recording'),
  ]
  return {
    primary,
    buttons: canCreateLead ? [action('create_lead')] : [],
    menu: menu.filter(Boolean),
  }
}

/** The list row's right-click items: the call button, then Create Lead for an unknown number. */
export function getCallRowActions(options) {
  const { primary, buttons } = getCallActions(options)
  return [primary, ...buttons].filter(Boolean)
}

/**
 * The medium a call back uses: the call's own if it is still set up, else the
 * user's default if that is, else null (the call bar asks or picks the one set up).
 */
export function getCallMedium(medium, isEnabled, userDefault) {
  const enabled = (name) => CALL_MEDIUMS.includes(name) && isEnabled(name)
  if (enabled(medium)) return medium
  return enabled(userDefault) ? userDefault : null
}

/** The number of the party who is not a CRM user: the caller's on an incoming call. */
export function getOtherNumber(call) {
  return call.type === 'Incoming' ? call.from : call.to
}

function getCallBack(call) {
  const incoming = call.type === 'Incoming'
  if (call.status === 'Completed') {
    return action(incoming ? 'call_back' : 'call_again')
  }
  if (!UNANSWERED.includes(call.status)) return null
  // a missed call is waiting on the user: its call back is the solid button
  return incoming
    ? { ...action('call_back'), solid: true }
    : action('call_again')
}

function isFollowUpCall(call) {
  return call.type === 'Outgoing' && UNANSWERED.includes(call.status)
}

const ACTIONS = {
  call_back: { label: () => __('Call back'), icon: 'lucide-phone' },
  call_again: { label: () => __('Call again'), icon: 'lucide-phone' },
  create_lead: { label: () => __('Create Lead'), icon: 'lucide-user-plus' },
  add_note: { label: () => __('Add Note'), icon: 'lucide-notebook-pen' },
  add_task: { label: () => __('Add Task'), icon: 'lucide-square-check' },
  add_follow_up: {
    label: () => __('Add follow-up task'),
    icon: 'lucide-calendar-clock',
  },
  download_recording: {
    label: () => __('Download recording'),
    icon: 'lucide-download',
  },
}

function action(name) {
  const { label, icon } = ACTIONS[name]
  return { name, label: label(), icon }
}
