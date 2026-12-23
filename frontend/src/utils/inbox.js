import WhatsAppIcon from '@/components/Icons/WhatsAppIcon.vue'
import LucideInbox from '~icons/lucide/inbox'
import { dayjsLocal } from 'frappe-ui'
import { formatPhone, phoneDigits } from '@/utils/callLog'
import { recordRoute } from '@/utils/home'
import { markRaw } from 'vue'

export const FOLDERS = ['inbox', 'snoozed', 'done', 'unmatched']
export const SCOPES = ['me', 'unassigned', 'all', 'user']
export const CHANNELS = ['Email', 'WhatsApp', 'Call']

// WhatsApp's is the record page's WhatsApp tab icon
const CHANNEL_ICONS = {
  Email: 'lucide-mail',
  WhatsApp: markRaw(WhatsAppIcon),
  Call: 'lucide-phone-missed',
}

/** The conversation lists' `<List>` props: channel icon; record and time over the message and its holders. */
export const INBOX_LIST = { columns: ['1rem', 'minmax(0,1fr)'], rowHeight: 64 }

/** The list the route asks for: `get_items`' folder, scope, user and channel. */
export function getInboxFilters(route) {
  const folder = FOLDERS.includes(route.params.folder)
    ? route.params.folder
    : 'inbox'
  // Unmatched lists the user's own senders on every channel
  if (folder === 'unmatched')
    return {
      folder: 'Unmatched',
      scope: 'me',
      user: null,
      channel: null,
      unread: null,
    }
  return {
    folder: folder[0].toUpperCase() + folder.slice(1),
    ...getListFilters(route.query),
  }
}

// scope, user, channel and unread, from the query or a saved view's filters;
// unknown values fall back, as get_view_counts drops them
function getListFilters({ scope, user, channel, unread } = {}) {
  const knownScope = SCOPES.includes(scope) ? scope : 'me'
  // a teammate's list needs the teammate
  const shownScope = knownScope === 'user' && !user ? 'me' : knownScope
  return {
    scope: shownScope,
    user: shownScope === 'user' ? user : null,
    channel: CHANNELS.includes(channel) ? channel : null,
    // only true is sent: get_items reads any value it is given as a flag
    unread: unread == 1 || unread === true ? true : null,
  }
}

/** The doctype whose CRM View Settings rows are the Inbox's saved views. */
export const INBOX_VIEW_DOCTYPE = 'CRM Inbox Item'

/** A saved Inbox view's list filters (its stored `filters`, JSON text or an object). */
export function getViewFilters(view) {
  const stored =
    typeof view?.filters === 'string'
      ? JSON.parse(view.filters || '{}')
      : view?.filters
  return getListFilters(stored || {})
}

/** The filters a new view stores: the Inbox's own query keys, not database filters. */
export function getStoredViewFilters({ scope, user, channel, unread }) {
  return Object.fromEntries(
    Object.entries({ scope, user, channel, unread: unread ? 1 : null }).filter(
      ([, value]) => value,
    ),
  )
}

/** The query that opens a saved view, or the plain Inbox for none; every key, so a switch clears the last view's. */
export function getInboxViewQuery(view) {
  const { scope, user, channel, unread } = getViewFilters(view)
  return {
    view: view?.name ? String(view.name) : null,
    scope: scope === 'me' ? null : scope,
    user,
    channel,
    unread: unread ? '1' : null,
  }
}

/** The Inbox open on a saved view, query keys without a value left out. */
export function getInboxViewRoute(view) {
  const query = Object.fromEntries(
    Object.entries(getInboxViewQuery(view)).filter(([, value]) => value),
  )
  return { name: 'Inbox', query }
}

/** A saved Inbox view's icon: its own, else its channel's, else the Inbox's. */
export function getViewIcon(view) {
  if (view.icon) return view.icon
  const { channel } = getViewFilters(view)
  return channel ? channelIcon(channel) : markRaw(LucideInbox)
}

/** Whether the list's filters differ from the open saved view's. */
export function isViewModified(filters, view) {
  if (!view) return false
  const saved = getViewFilters(view)
  return ['scope', 'user', 'channel', 'unread'].some(
    (key) => (filters[key] || null) !== (saved[key] || null),
  )
}

/**
 * One row per lead or deal: in "Everyone I can see" a record held by two users
 * comes back twice. Rows come newest first, so the first is kept, unless the
 * session user holds one, which Done and Snooze can act on.
 */
export function oneRowPerRecord(rows, sessionUser) {
  const byRecord = new Map()
  for (const row of rows) {
    const key = recordKey(row)
    const kept = byRecord.get(key)
    if (!kept || (row.user === sessionUser && kept.user !== sessionUser))
      byRecord.set(key, row)
  }
  return [...byRecord.values()]
}

/**
 * The users holding each record, by `recordKey`: those of every row
 * oneRowPerRecord merged into the record's one row, the session user first,
 * then in row order. Unassigned rows hold no one.
 */
export function getRecordHolders(rows, sessionUser) {
  const holders = new Map()
  for (const row of rows) {
    if (!row.user) continue
    const key = recordKey(row)
    const users = holders.get(key) || []
    if (users.includes(row.user)) continue
    if (row.user === sessionUser) users.unshift(row.user)
    else users.push(row.user)
    holders.set(key, users)
  }
  return holders
}

/** A row's lead or deal, as one key: the same name can be a lead and a deal. An Unmatched row, on none, is its own. */
export function recordKey(row) {
  if (isUnmatched(row)) return row.name
  return `${row.reference_doctype}\u0000${row.reference_name}`
}

/** An Unmatched row: a sender on no lead or deal. */
export function isUnmatched(row) {
  return !row.reference_doctype
}

/** An Unmatched sender's email address, not a phone number. */
export function isEmailSender(row) {
  return (row.sender || '').includes('@')
}

/**
 * A row's title: its record's, else an Unmatched sender's name, else their address or number.
 * A record titled by the sender's own address, or a lead by its part before the @ (a lead
 * made from an email), takes the sender's name instead.
 */
export function getRowTitle(row) {
  const name = row.sender_name?.trim()
  if (isUnmatched(row)) return name || getSenderAddress(row)
  const title = row.title || row.reference_name
  const address = isEmailSender(row) ? row.sender.toLowerCase() : ''
  const key = title?.trim().toLowerCase()
  const isLocalPart =
    row.reference_doctype === 'CRM Lead' && key === address.split('@')[0]
  const isSendersAddress = key === address || isLocalPart
  return address && isSendersAddress && name ? name : title
}

/** An Unmatched sender's address, or their number grouped for reading. */
export function getSenderAddress(row) {
  return isEmailSender(row) ? row.sender : formatPhone(row.sender)
}

/** The name before a row's preview: none when it is the row's own title. */
export function getRowSenderName(row) {
  const name = row.sender_name?.trim()
  const title = (getRowTitle(row) || '').trim()
  if (!name || name.toLowerCase() === title.toLowerCase()) return ''
  return name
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

/** The system's time format without seconds, "HH:mm" or "hh:mm a". */
export function timeFormat() {
  const format = window.sysdefaults?.time_format || 'HH:mm:ss'
  return format.replace(':ss', '')
}

/** A snoozed row's time: "Until reply", or "Until" and when it comes back as inboxTime puts it. */
export function getSnoozedTime(row, now = dayjsLocal()) {
  if (row.until_reply) return __('Until reply')
  return __('Until {0}', [inboxTime(row.snoozed_until, now)])
}

/** Snoozed rows, the next to come back first; those waiting for a reply have no time and come last. */
export function sortBySnoozeEnd(rows) {
  const end = (row) => (row.until_reply ? '' : row.snoozed_until) || '~'
  return [...rows].sort((a, b) =>
    end(a) < end(b) ? -1 : end(a) > end(b) ? 1 : 0,
  )
}

/**
 * The pane's Snooze button on a snoozed item: "Until reply", "Until 09:00"
 * today, else with the day, "Until Fri 09:00", or the date past a week.
 */
export function getSnoozeLabel(item, now = dayjsLocal()) {
  if (item.until_reply) return __('Until reply')
  if (!item.snoozed_until) return ''
  const until = dayjsLocal(item.snoozed_until)
  const days = Math.round(
    until.startOf('day').diff(now.startOf('day'), 'day', true),
  )
  const time = until.format(timeFormat())
  if (days === 0) return __('Until {0}', [time])
  const day = until.format(days > 0 && days < 7 ? 'ddd' : 'MMM D')
  return __('Until {0} {1}', [day, time])
}

/** A full date and time, "Wed, Dec 16, 2026 · 16:40", in the system time format. */
export function fullDateTime(datetime) {
  return dayjsLocal(datetime).format(`ddd, MMM D, YYYY · ${timeFormat()}`)
}

/** fullDateTime without the year when it is this year's: "Wed, Dec 16 · 16:40". */
export function shortDateTime(datetime, now = dayjsLocal()) {
  const date = dayjsLocal(datetime)
  if (date.year() !== now.year()) return fullDateTime(datetime)
  return date.format(`ddd, MMM D · ${timeFormat()}`)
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

/** The tab a pane opens on: Email when the address names one email (`?email=`), else the item's channel's. */
export function getDefaultPaneTab(item, query) {
  return query.email ? 'email' : channelTab(item.last_channel)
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
 * A thread's emails as the rows it shows: `open` for its latest email and
 * those in `opened`, unless the user folded them back (`folded`), `folded`
 * (one line) for the rest. Two or more folded in a row are one `more` row;
 * once the thread is `expanded` every email has its own row, so opening one
 * moves no other. The latest email and one the user folded back always have
 * their own. `opened` and `folded` are Sets of email keys.
 */
export function foldEmails(
  emails,
  { opened, folded: closed = new Set(), expanded = false },
) {
  const latest = emails.at(-1)
  const rows = []
  let run = []
  const endRun = () => {
    if (run.length > 1 && !expanded)
      // keyed by its last email: older ones that load join at the start
      rows.push({ kind: 'more', key: `more-${run.at(-1).key}`, emails: run })
    else rows.push(...run.map((email) => toRow('folded', email)))
    run = []
  }
  for (const email of emails) {
    const isShown = email === latest || opened.has(email.key)
    const isClosed = closed.has(email.key)
    if (!isShown && !isClosed) {
      run.push(email)
      continue
    }
    endRun()
    rows.push(toRow(isClosed ? 'folded' : 'open', email))
  }
  endRun()
  return rows
}

function toRow(kind, email) {
  return { kind, key: email.key, email }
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

/**
 * Reply all when it writes to someone a Reply leaves out, as the email card's
 * button and R do. A Reply goes to the sender, or to the To of the user's own
 * email; Reply all adds the other To and Cc but the user, and the Bcc (the
 * writer's replyFill).
 */
export function isReplyAll(email, user) {
  const me = (user || '').toLowerCase()
  const addresses = (list) =>
    getAddressNames(list)
      .map((one) => one.address.toLowerCase())
      .filter((address) => address.includes('@'))
  const [sender] = addresses(email.sender)
  const isMine = sender === me
  const replyTo = isMine ? addresses(email.to) : [sender]
  const others = [
    ...(isMine ? [] : addresses(email.to)),
    ...addresses(email.cc),
  ]
  return (
    others.some((address) => address !== me && !replyTo.includes(address)) ||
    addresses(email.bcc).length > 0
  )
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

/** Who sent an email, by name: the user as "me", else the author's or the address's name. */
export function getSenderName(email, user) {
  const sender = getAddressNames(email.data?.sender, user)[0]
  if (sender?.name === __('me')) return sender.name
  return email.author?.fullname || sender?.name || __('Unknown')
}

/**
 * A call's line from its CRM Call Log row: `kind`, "Missed call", and
 * `detail`, what our user did and how it ended: "rang Ana Silva", "Ana Silva
 * picked up · 5m 12s", "Ana Silva called · No one picked up". On a deal
 * (`doctype`), which can have several contacts, it names the customer too:
 * "Mark Lee rang Ana Silva"; elsewhere the pane's own title does.
 */
export function getCallLines(call, doctype) {
  const isIncoming = call.type === 'Incoming'
  const user = (isIncoming ? call._receiver : call._caller)?.label
  const customer = doctype === 'CRM Deal' ? getCallCustomer(call) : ''
  if (isIncoming && call.status === 'No Answer')
    return { kind: __('Missed call'), detail: getRang(customer, user) }
  const isAnswered = call.status === 'Completed'
  const details = [
    ...(isIncoming
      ? [
          customer && __('{0} called', [customer]),
          user && isAnswered && __('{0} picked up', [user]),
        ]
      : [getCalled(user, customer)]),
    isAnswered ? call._duration : getCallOutcome(call.status),
  ]
  return {
    kind: isIncoming ? __('Incoming call') : __('Outgoing call'),
    detail: details.filter(Boolean).join(' · '),
  }
}

function getRang(customer, user) {
  if (customer && user) return __('{0} rang {1}', [customer, user])
  if (customer) return __('{0} called', [customer])
  return user ? __('rang {0}', [user]) : ''
}

function getCalled(user, customer) {
  if (customer && user) return __('{0} called {1}', [user, customer])
  if (customer) return __('called {0}', [customer])
  return user ? __('{0} called', [user]) : ''
}

// the contact the server matched to the number, else the number: it says
// "Unknown" for none (parse_call_log in crm_call_log.py)
function getCallCustomer(call) {
  const isIncoming = call.type === 'Incoming'
  const label = (isIncoming ? call._caller : call._receiver)?.label
  if (label && label !== 'Unknown') return label
  return (isIncoming ? call.from : call.to) || ''
}

function getCallOutcome(status) {
  if (status === 'No Answer') return __('No one picked up')
  if (status === 'Busy') return __('Declined')
  return status && __(status)
}

/**
 * The person of a record a name in the Inbox stands for: the one with its
 * contact ID, else its email, else its phone, else its name, or null. Each of
 * `people` has `full_name`, `emails` and `phones`, and a deal's contact its
 * `contact` ID.
 */
export function findPerson(people, { contact, email, phone, label }) {
  const address = (email || '').toLowerCase()
  const number = phoneDigits(phone)
  const byEmail = (person) =>
    person.emails.some((one) => (one || '').toLowerCase() === address)
  const byPhone = (person) =>
    person.phones.some((one) => phoneDigits(one) === number)
  return (
    (contact && people.find((person) => person.contact === contact)) ||
    (address && people.find(byEmail)) ||
    (number && people.find(byPhone)) ||
    (label && people.find((person) => person.full_name === label)) ||
    null
  )
}
