import { getAddressNames, getSenderName, inboxTime } from '@/utils/inbox'

/** Whether a thread's latest email came from the other side; false when Frappe does not say (frappe/frappe#49929). */
export function needsReply(emails) {
  return emails.at(-1)?.data?.sentOrReceived === 'Received'
}

/** The files on a thread's emails. */
export function countFiles(emails) {
  return emails.reduce(
    (count, email) => count + (email.data?.attachments?.length || 0),
    0,
  )
}

/**
 * How many emails a thread has: "1 email", "7 emails". While older ones are
 * not loaded (`hasOlder`) the count is a lower bound, "20+ emails", and
 * nothing for one.
 */
export function getEmailCount(emails, { hasOlder = false } = {}) {
  if (emails.length === 1) return hasOlder ? '' : __('1 email')
  if (hasOlder) return __('{0}+ emails', [emails.length])
  return __('{0} emails', [emails.length])
}

/** A thread's count and when it began, "7 emails since Thu"; the count alone while older emails are not loaded. */
export function getThreadSpan(emails, { hasOlder = false, now } = {}) {
  if (hasOlder) return getEmailCount(emails, { hasOlder })
  const since = inboxTime(emails[0]?.timestamp, now)
  if (since === __('Yesterday'))
    return __('{0} emails since yesterday', [emails.length])
  return __('{0} emails since {1}', [emails.length, since])
}

/** The times of the first and last email, "Thu – Yesterday"; one time when both read the same. */
export function getTimeRange(emails, now) {
  const [first, last] = [emails[0], emails.at(-1)].map((email) =>
    inboxTime(email?.timestamp, now),
  )
  return first === last ? first : `${first} – ${last}`
}

/**
 * The people on a thread, `[{ address, name, label, image }]`: who wrote, in
 * the order they first did, then those only addressed. `name` is "me" for the
 * user, `label` the full name behind it.
 */
export function getThreadPeople(emails, user) {
  const people = new Map()
  const add = ({ name, address }, author) => {
    const key = address.toLowerCase()
    if (people.has(key)) return
    people.set(key, {
      address,
      name,
      label: author?.fullname || name,
      image: author?.image,
    })
  }
  for (const email of emails) {
    const [sender] = getAddressNames(email.data?.sender, user)
    if (sender)
      add({ ...sender, name: getSenderName(email, user) }, email.author)
  }
  for (const { data } of emails)
    for (const list of [data?.to, data?.cc])
      getAddressNames(list, user).forEach((person) => add(person))
  return [...people.values()]
}
