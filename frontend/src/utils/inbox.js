import { dayjsLocal } from 'frappe-ui'
import { recordRoute } from '@/utils/home'

export const FOLDERS = ['inbox', 'snoozed', 'done']
export const SCOPES = ['me', 'unassigned', 'all', 'user']
export const CHANNELS = ['Email', 'WhatsApp', 'Call']

const CHANNEL_ICONS = {
  Email: 'lucide-mail',
  WhatsApp: 'lucide-message-circle',
  Call: 'lucide-phone-missed',
}

/** The list the route asks for: `get_items`' folder, scope, user and channel. */
export function getInboxFilters(route) {
  const folder = FOLDERS.includes(route.params.folder)
    ? route.params.folder
    : 'inbox'
  const { scope, user, channel } = route.query
  const knownScope = SCOPES.includes(scope) ? scope : 'me'
  // a teammate's list needs the teammate
  const shownScope = knownScope === 'user' && !user ? 'me' : knownScope
  return {
    folder: folder[0].toUpperCase() + folder.slice(1),
    scope: shownScope,
    user: shownScope === 'user' ? user : null,
    channel: CHANNELS.includes(channel) ? channel : null,
  }
}

/**
 * One row per lead or deal: in "Everyone I can see" a record held by two users
 * comes back twice. Rows come newest first, so the first is kept, unless the
 * session user holds one, which Done and Snooze can act on.
 */
export function oneRowPerRecord(rows, sessionUser) {
  const byRecord = new Map()
  for (const row of rows) {
    const key = `${row.reference_doctype}\u0000${row.reference_name}`
    const kept = byRecord.get(key)
    if (!kept || (row.user === sessionUser && kept.user !== sessionUser))
      byRecord.set(key, row)
  }
  return [...byRecord.values()]
}

export function channelIcon(channel) {
  return CHANNEL_ICONS[channel] || 'lucide-mail'
}

/** The record page, on the tab of the item's latest message. */
export function itemRoute(item) {
  const route = recordRoute({
    doctype: item.reference_doctype,
    name: item.reference_name,
  })
  const tab = { WhatsApp: '#whatsapp', Call: '#calls' }[item.last_channel]
  return { ...route, hash: tab || '#emails' }
}

/**
 * A row's time: the time today, Yesterday or Tomorrow, the weekday this week, else the date.
 * `now` must be in the same time zone as the row's time, which dayjsLocal gives.
 */
export function inboxTime(datetime, now = dayjsLocal()) {
  if (!datetime) return ''
  const date = dayjsLocal(datetime)
  // rounded: a day that changes the clock is 23 or 25 hours long
  const days = Math.round(
    now.startOf('day').diff(date.startOf('day'), 'day', true),
  )
  if (days === 0) return date.format(timeFormat())
  if (days === 1) return __('Yesterday')
  if (days === -1) return __('Tomorrow')
  if (days > 1 && days < 7) return date.format('ddd')
  return date.format(date.year() === now.year() ? 'MMM D' : 'MMM D, YYYY')
}

// the system's time format without seconds
function timeFormat() {
  const format = window.sysdefaults?.time_format || 'HH:mm:ss'
  return format.replace(/:ss$/, '')
}

const DATETIME = 'YYYY-MM-DD HH:mm:ss'
const MORNING = '09:00:00'

/**
 * The snooze menu's fixed times, as `{ key, until }` with `until` the user's
 * local time: three hours on while that is still today, tomorrow morning and
 * next Monday morning. `now` is the user's local time, which dayjsLocal gives.
 */
export function getSnoozeTimes(now = dayjsLocal()) {
  const times = []
  const later = now.add(3, 'hour')
  if (later.isSame(now, 'day'))
    times.push({ key: 'later', until: later.format(DATETIME) })
  const tomorrow = now.add(1, 'day').format('YYYY-MM-DD')
  times.push({ key: 'tomorrow', until: `${tomorrow} ${MORNING}` })
  // Sunday is 0, so Monday is one day after it and a week after a Monday
  const toMonday = (8 - now.day()) % 7 || 7
  const monday = now.add(toMonday, 'day').format('YYYY-MM-DD')
  times.push({ key: 'nextWeek', until: `${monday} ${MORNING}` })
  return times
}
