import { dayjsLocal } from 'frappe-ui'
import DOMPurify from 'dompurify'

/** The draft fields of a Forward of `email`: no recipients, "Fwd:" subject, the original quoted under a header block. */
export function forwardDraft(email, attachments = []) {
  return {
    to: [],
    cc: [],
    bcc: [],
    subject: forwardSubject(email.data.subject ?? ''),
    inReplyTo: '',
    quoted: forwardQuote(email),
    attachments,
  }
}

/** "Fwd:" only when the subject does not already start with Fwd: or Fw:. */
export function forwardSubject(subject) {
  if (/^\s*fwd?\s*:/i.test(subject)) return subject
  return __('Fwd: {0}', [subject])
}

/** Gmail's block: a "Forwarded message" line, From, Date, Subject, To and Cc, then the original body. */
export function forwardQuote(email) {
  const doc = document.implementation.createHTMLDocument('')
  const header = doc.createElement('p')
  const lines = [
    `---------- ${__('Forwarded message')} ---------`,
    ...headerLines(email),
  ]
  lines.forEach((line, index) => {
    if (index) header.append(doc.createElement('br'))
    header.append(line)
  })
  const body = doc.createElement('div')
  // the body as the timeline showed it; scripts and styles stay out of the writer
  body.innerHTML = DOMPurify.sanitize(email.data.content ?? '', {
    FORBID_TAGS: ['style'],
  })
  doc.body.append(header, body)
  return doc.body.innerHTML
}

function headerLines(email) {
  const { sender, subject, to, cc } = email.data
  const name = email.author?.fullname
  const from = name && name !== sender ? `${name} <${sender}>` : sender
  return [
    [__('From'), from],
    [__('Date'), email.timestamp && dayjsLocal(email.timestamp).format('LLL')],
    [__('Subject'), subject],
    [__('To'), to],
    [__('Cc'), cc],
  ]
    .filter(([, value]) => value)
    .map(([label, value]) => `${label}: ${value}`)
}
