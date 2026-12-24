// A forward quotes the original under a Gmail-style header block and starts with no recipients.
import { describe, expect, it, vi } from 'vitest'

vi.mock('frappe-ui', () => ({
  dayjsLocal: (value) => ({ format: () => `on ${value}` }),
}))

import {
  forwardDraft,
  forwardQuote,
  forwardSubject,
} from '@/components/GenericRecord/timeline/forwardDraft'

const email = {
  timestamp: '2026-12-07 10:00:00',
  author: { fullname: 'Lena Ortiz', email: 'lena@example.com' },
  data: {
    name: 'e1',
    subject: 'Pricing',
    sender: 'lena@example.com',
    to: 'admin@example.com',
    cc: '',
    content: '<p>Our <b>budget</b></p>',
  },
}

describe('forwardSubject', () => {
  it('adds Fwd: once', () => {
    expect(forwardSubject('Pricing')).toBe('Fwd: Pricing')
    expect(forwardSubject('Fwd: Pricing')).toBe('Fwd: Pricing')
    expect(forwardSubject('FW: Pricing')).toBe('FW: Pricing')
    expect(forwardSubject('Re: Pricing')).toBe('Fwd: Re: Pricing')
  })
})

describe('forwardQuote', () => {
  it('puts From, Date, Subject and To over the body, and leaves out an empty Cc', () => {
    const quote = forwardQuote(email)
    expect(quote).toContain('---------- Forwarded message ---------')
    expect(quote).toContain('From: Lena Ortiz &lt;lena@example.com&gt;')
    expect(quote).toContain('Date: on 2026-12-07 10:00:00')
    expect(quote).toContain('Subject: Pricing')
    expect(quote).toContain('To: admin@example.com')
    expect(quote).not.toContain('Cc:')
    expect(quote).toContain('<p>Our <b>budget</b></p>')
  })

  // one at a time: happy-dom's walker skips the node after one DOMPurify removes
  it.each(['<script>alert(1)</script>', '<style>p{}</style>'])(
    'drops %s from the body',
    (tag) => {
      const content = `<p>Our <b>budget</b></p>${tag}`
      const quote = forwardQuote({ ...email, data: { ...email.data, content } })
      expect(quote).toContain('<p>Our <b>budget</b></p></div>')
    },
  )

  it('keeps header text as text', () => {
    const quote = forwardQuote({
      ...email,
      data: { ...email.data, subject: '<img src=x onerror=alert(1)>' },
    })
    expect(quote).not.toContain('<img')
  })
})

describe('forwardDraft', () => {
  it('clears the recipients and the thread, and takes the attachments', () => {
    const file = { name: 'F-1', file_name: 'quote.pdf', file_url: '/x' }
    expect(forwardDraft(email, [file])).toMatchObject({
      to: [],
      cc: [],
      bcc: [],
      subject: 'Fwd: Pricing',
      inReplyTo: '',
      attachments: [file],
    })
  })
})
