import { usersStore } from '@/stores/users'
import * as composer from '@framework/ui/components/Composer'
import { call, frappeRequest } from 'frappe-ui'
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
 * draft with no recipient goes to the record's own `email`, unless it quotes
 * another email: a forward starts with none.
 */
export function openRecordEmail(doctype, doc, to) {
  if (typeof to === 'string' && to) {
    return composer.openEmail(doctype, doc.name, { to: [to] })
  }
  const draft = composer.getEmailDraft(doctype, doc.name)
  composer.openEmail(doctype, doc.name, recordRecipients(draft, doc.email))
}

/** `{ to }` for a draft that has no recipient of its own and does not quote another email. */
export function recordRecipients(draft, email) {
  const keepsRecipients = draft?.to.length || draft?.quoted
  return !keepsRecipients && email ? { to: [email] } : {}
}

export function loadUserSignature() {
  return frappeRequest({
    url: '/api/method/crm.api.activity.ui.get_user_signature',
    method: 'GET',
  })
}

/**
 * The user's signature as the writer puts it under a new email: after an empty
 * paragraph, where the user writes (the server's leading break was that line).
 */
export async function getEmailSignature() {
  const signature = await loadUserSignature()
  if (!signature) return ''
  return `<p></p>${signature.replace(/^<br>/, '').replace(/\n/g, '<br>')}`
}

/** The addresses that opted out of the record's emails, for the writer's warning. */
export function getUnsubscribedEmails(doctype, name, emails) {
  return call('crm.api.activity.get_unsubscribed_emails', {
    emails,
    doctype,
    name,
  })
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
 * Show the email writer's template picker on the record, as the palette's
 * Insert email template does after it opens the writer.
 */
export async function openEmailTemplatePicker(doctype, name) {
  if (composer.openEmailTemplates) {
    return composer.openEmailTemplates(doctype, name)
  }
  // frappe before frappe/frappe#49137: click the writer's button once it shows
  for (let frame = 0; frame < 60; frame++) {
    const button = document.querySelector('[data-email-templates]')
    if (button) return button.click()
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
}
