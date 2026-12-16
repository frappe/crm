import PhoneIcon from '@/components/Icons/PhoneIcon.vue'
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
import CallPartyCell from './CallPartyCell.vue'
import { callBack, isRowAction } from './callCommands'
import { getCallParty, getCallTitle, isOtherPartyNumber } from './callColumns'
import { CREATE_LEAD } from './record'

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
// and Create Lead for a number that belongs to no lead or deal: the record's
// own action (record.js), so both open the same form
const CALL_ROW_ACTIONS = {
  call_back: {
    label: () => __('Call back'),
    icon: 'lucide-phone',
    hidden: (page, row) => !isRowAction(row, 'call_back'),
    run: (page, row) => callBack(row),
  },
  call_again: {
    label: () => __('Call again'),
    icon: 'lucide-phone',
    hidden: (page, row) => !isRowAction(row, 'call_again'),
    run: (page, row) => callBack(row),
  },
  create_lead: CREATE_LEAD,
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
