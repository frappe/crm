// How a call's number, length and status read. Safe to import from a list or
// record script: nothing here translates or loads as the module loads.

// the country codes whose numbers group as their owners write them
const GROUPED_CODES = ['1', '44', '91']

export const statusColorMap = {
  Completed: 'green',
  Busy: 'amber',
  Failed: 'red',
  Initiated: 'gray',
  Queued: 'gray',
  Canceled: 'gray',
  Ringing: 'gray',
  'No Answer': 'red',
  'In Progress': 'blue',
}

// 'No Answer' only reads as "Missed Call" for incoming calls — an unanswered
// outgoing call wasn't missed by the CRM user who placed it.
export function getCallStatusLabel(status, type) {
  if (status === 'No Answer' && type === 'Incoming') return __('Missed Call')
  if (status === 'Busy') return __('Declined')
  return status ? __(status) : status
}

/** A call party's name, else their number: the server names a number it matched to no one "Unknown". */
export function getCallPartyName(party, number) {
  const label = party?.label
  return (label !== 'Unknown' && label) || number || label || ''
}

/** A number's last ten digits: the same number with or without its country code. */
export function phoneDigits(phone) {
  return (phone || '').replace(/\D/g, '').slice(-10)
}

/** "+14155550123" as "+1 415 555 0123"; another number is grouped by its last four digits. */
export function formatPhone(value) {
  if (!value) return ''
  const digits = String(value).replace(/\D/g, '')
  const code = String(value).startsWith('+')
    ? GROUPED_CODES.find((c) => digits.startsWith(c))
    : null
  const number = code ? digits.slice(code.length) : digits
  const grouped = groupDigits(number, code).join(' ')
  if (code) return `+${code} ${grouped}`
  return String(value).startsWith('+') ? `+${grouped}` : grouped
}

function groupDigits(number, code) {
  if (number.length === 10 && code === '91') {
    return [number.slice(0, 5), number.slice(5)]
  }
  if (number.length === 10) {
    return [number.slice(0, 3), number.slice(3, 6), number.slice(6)]
  }
  if (number.length > 4) return [number.slice(0, -4), number.slice(-4)]
  return [number]
}

/** A player's time, "12:34" or "1:02:03". */
export function clock(seconds) {
  const [h, m, s] = splitSeconds(seconds)
  const pad = (n) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

/** A length in words, "12m 34s", so it does not read as a time of day. */
export function spoken(seconds) {
  const [h, m, s] = splitSeconds(seconds)
  if (h) return `${h}h ${m}m`
  return m ? `${m}m ${s}s` : `${s}s`
}

function splitSeconds(seconds) {
  const total = Math.max(0, Math.round(seconds || 0))
  return [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60]
}
