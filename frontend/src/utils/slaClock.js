import { isCustomerMessage } from '@/utils/statusSource'

const MINUTE = 60 * 1000
const START_TOLERANCE = 5 * MINUTE
const DUE_STATUSES = ['First Response Due', 'Rolling Response Due']

// what a list fetches to draw the SLA cell: the fields getSlaClock reads
const SLA_FIELDS = [
  'sla_status',
  'response_by',
  'sla_creation',
  'first_responded_on',
  'first_response_time',
  'last_responded_on',
  'last_response_time',
  'last_inbound_at',
  'awaiting_reply_since',
]
// a response time and the time it was given
export const SLA_RESPONSE_TIMES = {
  first_response_time: 'first_responded_on',
  last_response_time: 'last_responded_on',
}
export const SLA_TIMESTAMP_KEYS = [
  'response_by',
  'first_responded_on',
  'last_responded_on',
]

const parseServerDate = (value) => new Date(String(value).replace(' ', 'T'))

/** Whether a doctype has an SLA clock: an `sla_status` and a `response_by` field. */
export function hasSla(meta) {
  const names = new Set((meta?.fields || []).map((field) => field.fieldname))
  return names.has('sla_status') && names.has('response_by')
}

/** The SLA fields a doctype has, for a list to fetch; none without an SLA clock. */
export function getSlaFields(meta) {
  if (!hasSla(meta)) return []
  const names = new Set(meta.fields.map((field) => field.fieldname))
  return SLA_FIELDS.filter((fieldname) => names.has(fieldname))
}

/**
 * The SLA clock of a lead or deal: when it started, its deadline, and where it stands at `now`.
 * `parse` turns a server datetime into a Date (the page passes one that knows the time zones).
 */
export function getSlaClock(doc, now = new Date(), parse = parseServerDate) {
  if (!doc.response_by) return null
  const date = (value) => (value ? parse(value) : null)
  const isRolling = isRollingResponse(doc)
  const dueAt = date(doc.response_by)
  const respondedAt = date(
    isRolling ? doc.last_responded_on : doc.first_responded_on,
  )
  const startAt =
    (isRolling &&
      date(
        doc.last_inbound_at ||
          doc.awaiting_reply_since ||
          doc.last_responded_on,
      )) ||
    date(doc.sla_creation) ||
    dueAt
  const isWaiting =
    DUE_STATUSES.includes(doc.sla_status) ||
    !respondedAt ||
    respondedAt < startAt
  const endAt = isWaiting ? now : respondedAt
  const base = { isRolling, startAt, dueAt, endAt }

  if (endAt > dueAt) {
    const state = isWaiting ? 'overdue' : 'late'
    return {
      ...base,
      state,
      fraction: 1,
      minutes: minutesBetween(dueAt, endAt),
    }
  }
  const fraction = getFraction(startAt, dueAt, endAt)
  if (isWaiting) {
    return {
      ...base,
      state: 'waiting',
      fraction,
      minutes: minutesBetween(now, dueAt),
    }
  }
  const responseSeconds = isRolling
    ? doc.last_response_time
    : doc.first_response_time
  const minutes =
    responseSeconds != null
      ? Math.floor(responseSeconds / 60)
      : minutesBetween(startAt, endAt)
  return { ...base, state: 'met', fraction, minutes }
}

/**
 * What started the clock: 'Email' or 'WhatsApp' when the customer message that set the status did,
 * else 'Message' (a rolling clock starts at the customer's message) or 'Created' (the record).
 */
export function getClockStart(doc, clock, parse = parseServerDate) {
  const {
    communication_status_source: source,
    communication_status_set_by: user,
    communication_status_set_on: setOn,
  } = doc
  const isStartMessage =
    isCustomerMessage(source, user) &&
    setOn &&
    Math.abs(parse(setOn) - clock.startAt) <= START_TOLERANCE
  if (isStartMessage) return source
  return clock.isRolling ? 'Message' : 'Created'
}

/** Where a clock stands in words: "1h 50m left", "Met in 25m" or "20m late". */
export function getSlaTimeText({ state, minutes }) {
  const duration = formatShortDuration(minutes)
  if (state === 'waiting') return __('{0} left', [duration])
  if (state === 'met') return __('Met in {0}', [duration])
  return __('{0} late', [duration])
}

/** "20m", "1h 50m", "1d 2h": the two largest units. */
export function formatShortDuration(minutes) {
  if (minutes < 1) return __('<1m')
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const rest = minutes % 60
  if (days) return hours ? __('{0}d {1}h', [days, hours]) : __('{0}d', [days])
  if (hours) return rest ? __('{0}h {1}m', [hours, rest]) : __('{0}h', [hours])
  return __('{0}m', [rest])
}

/** After the first reply: a later reply, or the customer wrote again (a late first reply is not rolling). */
export function isRollingResponse(doc) {
  const { first_responded_on, last_responded_on, last_inbound_at } = doc
  if (!first_responded_on || !last_responded_on) return false
  if (first_responded_on != last_responded_on) return true
  if (doc.sla_status === 'Rolling Response Due') return true
  return (
    doc.sla_status === 'Failed' &&
    Boolean(last_inbound_at && last_inbound_at > last_responded_on)
  )
}

function getFraction(startAt, dueAt, endAt) {
  const total = dueAt - startAt
  if (total <= 0) return 1
  return Math.min(1, Math.max(0, (endAt - startAt) / total))
}

function minutesBetween(from, to) {
  return Math.floor((to - from) / MINUTE)
}
