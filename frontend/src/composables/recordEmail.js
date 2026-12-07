import { usersStore } from '@/stores/users'
import { getEmailDraft, openEmail } from '@framework/ui/components/Composer'
import { call } from 'frappe-ui'
import { onScopeDispose } from 'vue'

const sentListeners = new Set()

/** The user's email accounts that can send, as the writer's From menu lists them. */
export async function getSenders() {
  const { getUser } = usersStore()
  const user = await call('frappe.client.get', {
    doctype: 'User',
    name: getUser().name,
  })
  return (user.user_emails || [])
    .filter((account) => account.enable_outgoing)
    .map((account) => ({
      email: account.email_id,
      label: account.email_account,
    }))
}

/**
 * Opens the writer on the record whose page is open; the page docks it. `to`
 * replaces the draft's recipients, as a contact's email does; without it, a
 * draft with no recipient goes to the record's own `email`.
 */
export function openRecordEmail(doctype, doc, to) {
  if (typeof to === 'string' && to) {
    return openEmail(doctype, doc.name, { to: [to] })
  }
  const hasRecipient = getEmailDraft(doctype, doc.name)?.to.length
  openEmail(
    doctype,
    doc.name,
    !hasRecipient && doc.email ? { to: [doc.email] } : {},
  )
}

/** The addresses that opted out of the record's emails, for the writer's warning. */
export function getUnsubscribedEmails(doctype, name, emails) {
  return call('crm.api.get_unsubscribed_emails', { emails, doctype, name })
}

/** Runs `callback` after an email on the record is sent or scheduled, while the caller's scope lives. */
export function onRecordEmailSent(doctype, name, callback) {
  const listener = (sent) => {
    if (sent.doctype === doctype && sent.name === name) callback(sent)
  }
  sentListeners.add(listener)
  onScopeDispose(() => sentListeners.delete(listener))
}

export function notifyEmailSent(sent) {
  sentListeners.forEach((listener) => listener(sent))
}

/**
 * Click Insert Email Template in the email writer once it shows, as the
 * palette's Insert email template does after it opens the writer: the
 * writer offers no other way in.
 */
export async function openEmailTemplatePicker() {
  for (let frame = 0; frame < 60; frame++) {
    const button = document.querySelector('[data-email-templates]')
    if (button) return button.click()
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
}
