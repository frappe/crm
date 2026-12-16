import WhatsAppIcon from '@/components/Icons/WhatsAppIcon.vue'
import { dayjsLocal } from 'frappe-ui'
import { recordRoute } from '@/utils/home'
import { markRaw } from 'vue'

export const FOLDERS = ['inbox', 'snoozed', 'done']
export const SCOPES = ['me', 'unassigned', 'all', 'user']
export const CHANNELS = ['Email', 'WhatsApp', 'Call']

// WhatsApp's is the record page's WhatsApp tab icon
const CHANNEL_ICONS = {
  Email: 'lucide-mail',
  WhatsApp: markRaw(WhatsAppIcon),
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

// the reading pane's tabs, in their fixed order, and the tab of each item channel
export const PANE_TABS = ['email', 'whatsapp', 'calls']
const CHANNEL_TABS = { Email: 'email', WhatsApp: 'whatsapp', Call: 'calls' }

/** The pane tab an item opens on: its latest message's channel. */
export function channelTab(channel) {
  return CHANNEL_TABS[channel] || 'email'
}

/** The pane's tabs as `{ value, count }`: the channels with a message, in fixed order. */
export function getPaneTabs(counts) {
  return PANE_TABS.filter((value) => counts[value] > 0).map((value) => ({
    value,
    count: counts[value],
  }))
}

/**
 * The tab the pane shows: the query's while the record has it, else the
 * item's channel's, else the first. Until the record's messages are loaded
 * the query's (or the item's) is kept, so the pane does not jump.
 */
export function getShownTab({ query, fallback, tabs, loaded }) {
  const values = tabs.map((tab) => tab.value)
  if (!loaded) return PANE_TABS.includes(query) ? query : fallback
  if (values.includes(query)) return query
  if (values.includes(fallback) || !values.length) return fallback
  return values[0]
}

const REPLY_PREFIX = /^\s*((re|fwd?|aw|sv)\s*(\[\d+\])?\s*:\s*)+/i
// more folded emails in a row than this fold behind an "N more" line
const MAX_FOLDED = 3

/** An email's subject without its Re: and Fwd: prefixes: the thread it belongs to. */
export function threadSubject(subject) {
  return (subject || '').replace(REPLY_PREFIX, '').trim()
}

/**
 * Emails as threads by subject, `[{ key, subject, emails }]`: each thread's
 * emails in time order, the threads by their latest email, so the newest
 * email is last, next to the reply.
 */
export function groupEmailsBySubject(emails) {
  const threads = new Map()
  for (const email of [...emails].sort(byTimestamp)) {
    const subject = threadSubject(email.data?.subject)
    const key = subject.toLowerCase()
    if (!threads.has(key)) threads.set(key, { key, subject, emails: [] })
    threads.get(key).emails.push(email)
  }
  return [...threads.values()].sort((a, b) =>
    byTimestamp(a.emails.at(-1), b.emails.at(-1)),
  )
}

/**
 * A thread's emails as the cards it shows: `open` for the latest email and
 * those in `opened`, `folded` (one line) for the rest. More than three folded
 * in a row keep the first and the last two, with a `more` row for the ones
 * between, unless one of the run is in `expanded`. `opened` and `expanded`
 * are Sets of email keys.
 */
export function foldEmails(emails, { latest, opened, expanded }) {
  const rows = []
  let run = []
  const folded = (email) => ({ kind: 'folded', key: email.key, email })
  const endRun = () => {
    const isCollapsed =
      run.length > MAX_FOLDED && !run.some((email) => expanded.has(email.key))
    if (isCollapsed) {
      const hidden = run.slice(1, -2)
      rows.push(
        folded(run[0]),
        { kind: 'more', key: `more-${hidden[0].key}`, emails: hidden },
        ...run.slice(-2).map(folded),
      )
    } else rows.push(...run.map(folded))
    run = []
  }
  for (const email of emails) {
    if (email.key !== latest && !opened.has(email.key)) {
      run.push(email)
      continue
    }
    endRun()
    rows.push({ kind: 'open', key: email.key, email })
  }
  endRun()
  return rows
}

/** An email body's first words, for its folded line: text only, quoted replies left out. */
export function emailSnippet(html) {
  const doc = new DOMParser().parseFromString(html || '', 'text/html')
  doc
    .querySelectorAll(
      'blockquote, .gmail_quote, .replied-content, style, script',
    )
    .forEach((element) => element.remove())
  // a space after each block, so paragraphs do not run together
  doc.body
    .querySelectorAll('p, div, br, li, tr, h1, h2, h3, h4')
    .forEach((element) => element.after(' '))
  return (doc.body.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200)
}

/**
 * The names in an address list ("Ana <ana@x.com>, bo@y.com"), the user's own
 * as "me": `[{ name, address }]`.
 */
export function getAddressNames(list, user) {
  return splitAddresses(list).map((entry) => {
    const match = entry.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/)
    const address = (match ? match[2] : entry).trim()
    const isMine = address.toLowerCase() === (user || '').toLowerCase()
    return { name: isMine ? __('me') : match?.[1] || address, address }
  })
}

/** An email's recipients in a line, "to me, Mark Dsouza": the To names, then Cc's. */
export function getRecipientSummary(email, user) {
  const names = [email.to, email.cc]
    .flatMap((list) => getAddressNames(list, user))
    .map((recipient) => recipient.name)
  return names.length ? __('to {0}', [names.join(', ')]) : ''
}

/** The Snooze menu's fixed choices, `{ key, label, until }`, from getSnoozeTimes. */
export function getSnoozeChoices(now = dayjsLocal()) {
  const labels = {
    later: __('Later today'),
    tomorrow: __('Tomorrow'),
    nextWeek: __('Next week'),
  }
  return getSnoozeTimes(now).map((time) => ({
    ...time,
    label: labels[time.key],
  }))
}

/** WhatsApp messages by day, `[{ day, label, messages }]`; the label is Today, Yesterday or the date. */
export function groupMessagesByDay(messages, now = dayjsLocal()) {
  const days = []
  for (const message of messages) {
    const date = dayjsLocal(message.creation)
    const day = date.format('YYYY-MM-DD')
    if (days.at(-1)?.day !== day)
      days.push({ day, label: dayLabel(date, now), messages: [] })
    days.at(-1).messages.push(message)
  }
  return days
}

function dayLabel(date, now) {
  if (date.isSame(now, 'day')) return __('Today')
  if (date.isSame(now.subtract(1, 'day'), 'day')) return __('Yesterday')
  return date.format(date.year() === now.year() ? 'ddd, MMM D' : 'MMM D, YYYY')
}

// commas inside a quoted display name do not split it
function splitAddresses(list) {
  const parts = []
  let current = ''
  let isQuoted = false
  for (const char of list || '') {
    if (char === '"') isQuoted = !isQuoted
    if (char === ',' && !isQuoted) {
      parts.push(current)
      current = ''
    } else current += char
  }
  parts.push(current)
  return parts.map((part) => part.trim()).filter(Boolean)
}

function byTimestamp(a, b) {
  return (a.timestamp || '').localeCompare(b.timestamp || '')
}
