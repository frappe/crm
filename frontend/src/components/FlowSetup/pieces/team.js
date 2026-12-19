/*
 * The Team piece's rules, kept apart from its screen: reading emails and
 * people lists, and working out what Send changes.
 */
export const ROLES = ['Sales User', 'Sales Manager']

const EMAIL = /[\w.+'-]+@[\w-]+(\.[\w-]+)+/g

/* `fill_piece` says user or manager; the list and the API use CRM role names. */
export function toRole(value) {
  return /manager/i.test(value || '') ? 'Sales Manager' : 'Sales User'
}

/* Every email in the text, lowercased, once each. */
export function parseEmails(text) {
  const found = String(text || '').match(EMAIL) ?? []
  return [...new Set(found.map((email) => email.toLowerCase()))]
}

/*
 * A pasted or uploaded people list: one person a line. A line's email is
 * its first email; its name the first other cell; a cell saying manager
 * makes them a Sales Manager. A line with no email stays, to show why.
 */
export function parsePeople(text) {
  const rows = []
  for (const line of String(text || '').split(/\r?\n/)) {
    const cells = line
      .split(/[,;\t]/)
      .map((cell) => cell.trim().replace(/^"|"$/g, ''))
      .filter(Boolean)
    if (!cells.length) continue
    const email = parseEmails(line)[0] ?? ''
    const others = cells.filter((cell) => !cell.includes('@'))
    const roleCell = others.find((cell) =>
      /^(sales )?(user|manager)$/i.test(cell),
    )
    const name = others.find((cell) => cell !== roleCell) ?? ''
    if (!email && rows.length === 0 && isHeader(cells)) continue
    rows.push({ name, email, role: toRole(roleCell) })
  }
  return rows
}

function isHeader(cells) {
  return cells.some((cell) => /^(e-?mail|name|role)/i.test(cell))
}

/*
 * What Send does: the new emails, grouped by role (one invite_by_email call
 * a role), and the sent invites removed from the list, to cancel.
 */
export function getInviteChanges(draft, sent) {
  const sentEmails = new Set(sent.map((invite) => invite.email))
  const draftEmails = new Set(draft.map((invite) => invite.email))
  const toSend = {}
  for (const invite of draft) {
    if (sentEmails.has(invite.email)) continue
    ;(toSend[invite.role] ??= []).push(invite.email)
  }
  return {
    toSend,
    sendCount: Object.values(toSend).flat().length,
    toCancel: sent.filter((invite) => !draftEmails.has(invite.email)),
  }
}

/* "maya.rao@example.com" → "Maya.rao", as the preview names invitees. */
export function nameOf(email) {
  const local = String(email || '').split('@')[0]
  return local.charAt(0).toUpperCase() + local.slice(1)
}
