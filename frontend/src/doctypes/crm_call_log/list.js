import PhoneIcon from '@/components/Icons/PhoneIcon.vue'
import { callEnabled } from '@/composables/telephony'
import { usersStore } from '@/stores/users'
import {
  formatPhone,
  getCallStatusLabel,
  spoken,
  statusColorMap,
} from '@/utils/callLog'
import { createInDialog } from '@/utils/recordDialog'
import { useTelemetry } from '@framework/ui/telemetry'
import { markRaw } from 'vue'
import { getCallRowActions } from './callActions'
import CallPartyCell from './CallPartyCell.vue'
import { getCallCommands } from './callCommands'
import { getCallParty, getCallTitle, isOtherPartyNumber } from './callColumns'

const getUser = (email) => usersStore().getUser(email)

const party = (fieldname) => ({
  component: markRaw(CallPartyCell),
  format: (value, row) => getCallParty(row, fieldname, getUser).label,
})

// the call button shows on the other party's number only, never on the user's own
const number = (fieldname) => ({
  format: (value) => formatPhone(value),
  fieldActions: (value, row) => isOtherPartyNumber(row, fieldname),
})

// How a call log's cells draw, in the list and on a phone row
export const CALL_COLUMNS = {
  caller: {
    ...party('caller'),
    // a phone row's line reads "Outgoing · Priya Shah"
    format: (value, row) => __(row.type),
  },
  receiver: {
    ...party('receiver'),
    format: (value, row) =>
      getCallParty(
        row,
        row.type === 'Incoming' ? 'receiver' : 'caller',
        getUser,
      ).label,
  },
  type: {
    format: (value) => __(value),
    icon: {
      Incoming: 'lucide-phone-incoming',
      Outgoing: 'lucide-phone-outgoing',
    },
  },
  status: {
    format: (value, row) => getCallStatusLabel(value, row.type),
    badge: statusColorMap,
  },
  duration: {
    format: (value) => (value ? spoken(value) : ''),
    icon: (value) => (value ? 'lucide-clock' : null),
  },
  from: number('from'),
  to: number('to'),
}

// a row's right-click: Call back or Call again by the call (callActions.js),
// and Create Lead for a number that belongs to no lead or deal
const ROW_ACTIONS = {
  call_back: { label: () => __('Call back'), icon: 'lucide-phone' },
  call_again: { label: () => __('Call again'), icon: 'lucide-phone' },
  create_lead: { label: () => __('Create Lead'), icon: 'lucide-user-plus' },
}

export const CALL_ROW_ACTIONS = Object.fromEntries(
  Object.entries(ROW_ACTIONS).map(([name, action]) => [
    name,
    {
      ...action,
      hidden: (page, row) => !getRowActionNames(row).includes(name),
      run: (page, row) =>
        getCallCommands({ log: row, open: page.open, reload: page.reload })[
          name
        ](),
    },
  ]),
)

/** The row's right-click actions by name (callActions.getCallRowActions). */
export function getRowActionNames(row) {
  return getCallRowActions({
    call: { type: row.type, status: row.status },
    isLinked: Boolean(row._reference),
    canCall: callEnabled.value,
    canWrite: true,
  }).map((action) => action.name)
}

// A call log opens in its dialog over the list (views.json); Create stays on the list
export default {
  columns: CALL_COLUMNS,
  // what the cells, a call back and the record's skeleton (its summary's
  // shape) read, whatever columns the user shows
  fetch: [
    'type',
    'status',
    'from',
    'to',
    'caller',
    'receiver',
    'telephony_medium',
    'recording_url',
  ],
  rowActions: CALL_ROW_ACTIONS,
  // a phone row's title: the other party's name, else their number, not the call's ID
  rowTitle: (row) => getCallTitle(row),
  create: (page, values) =>
    createInDialog('CRM Call Log', values, () =>
      useTelemetry().capture('call_log_created'),
    ),
  emptyState: {
    title: () => __('No call logs yet'),
    description: () =>
      __(
        'Calls made through Twilio or Exotel are logged here, along with calls you log by hand on a lead or deal.',
      ),
    docsLink: 'https://docs.frappe.io/crm/call-log',
    icon: markRaw(PhoneIcon),
  },
}
