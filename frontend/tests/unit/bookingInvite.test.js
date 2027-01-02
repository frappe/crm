import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'

const host = vi.hoisted(() => ({
  call: vi.fn(),
  request: vi.fn(),
  copyToClipboard: vi.fn(),
  openEmail: vi.fn(),
  getEmailDraft: vi.fn(),
  hasEmailDraft: vi.fn(),
  danger: vi.fn(),
}))

vi.mock('frappe-ui', () => ({
  call: host.call,
  frappeRequest: host.request,
  dayjs: (value) => ({ format: () => `formatted ${value}` }),
  dialog: { danger: host.danger },
}))
vi.mock('@/utils', () => ({ copyToClipboard: host.copyToClipboard }))
vi.mock('@framework/ui/components/Composer', () => ({
  openEmail: host.openEmail,
  getEmailDraft: host.getEmailDraft,
  hasEmailDraft: host.hasEmailDraft,
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    getUser: () => ({ name: 'sarah@example.com', first_name: 'Sarah' }),
  }),
}))

const {
  bookingEmailDraft,
  bookingPrimaryAction,
  bookingSectionState,
  openBookingEmail,
  useBookingInvite,
  recordDisplayName,
} = await import('@/composables/bookingInvite')

const DEMO = { name: 'demo', title: 'Product demo', duration: 30 }
const SIGNATURE = '<p></p><p>Sarah, Acme</p>'
const LINK = {
  url: 'https://crm.example.com/book/demo?invite=abc',
  pageTitle: 'Product demo',
  duration: 30,
  repFirstName: 'Sarah',
  guestFirstName: 'Noah',
  email: 'noah@example.com',
}
const LINK_PARAGRAPH =
  '<p>Pick any 30 minutes that suit you for a Product demo: ' +
  '<a href="https://crm.example.com/book/demo?invite=abc">Book a time with Sarah</a></p>'

const flush = () => new Promise((resolve) => setTimeout(resolve))

beforeEach(() => vi.clearAllMocks())

describe('bookingSectionState', () => {
  const ready = { pages: [DEMO], hasEmail: true, invite: { url: 'u' } }

  it('loads until the pages and the invite are in', () => {
    expect(bookingSectionState({ ...ready, pages: null })).toBe('loading')
    expect(bookingSectionState({ ...ready, invite: null })).toBe('loading')
  })

  it('says so when the user hosts no page, before asking for an email', () => {
    expect(bookingSectionState({ ...ready, pages: [], hasEmail: false })).toBe(
      'noPages',
    )
  })

  it('asks for an email when the record has none', () => {
    expect(
      bookingSectionState({ ...ready, hasEmail: false, invite: null }),
    ).toBe('noEmail')
  })

  it('shows a failed invite as an error, not a lasting skeleton', () => {
    expect(
      bookingSectionState({ ...ready, invite: null, error: 'No access' }),
    ).toBe('error')
  })

  it('is ready with an invite', () => {
    expect(bookingSectionState(ready)).toBe('ready')
  })
})

describe('bookingPrimaryAction', () => {
  it('sends the link while no date is picked', () => {
    expect(bookingPrimaryAction('ready', false)).toEqual({
      action: 'sendLink',
      label: 'Send link in an email',
      icon: 'lucide-mail',
      disabled: false,
    })
  })

  it('waits for the link before it can send it', () => {
    expect(bookingPrimaryAction('loading', false)).toMatchObject({
      action: 'sendLink',
      disabled: true,
    })
  })

  it('creates the event once a date is picked', () => {
    expect(bookingPrimaryAction('ready', true)).toEqual({
      action: 'create',
      label: 'Create event',
      icon: null,
      disabled: false,
    })
  })

  it('offers only Create event, off until a date, when there is no link', () => {
    for (const state of ['noPages', 'noEmail', 'error']) {
      expect(bookingPrimaryAction(state, false)).toMatchObject({
        action: 'create',
        disabled: true,
      })
      expect(bookingPrimaryAction(state, true)).toMatchObject({
        action: 'create',
        disabled: false,
      })
    }
  })
})

describe('bookingEmailDraft', () => {
  it('starts a new email with the greeting, the link and the signature', () => {
    expect(bookingEmailDraft(LINK, null, SIGNATURE)).toEqual({
      to: ['noah@example.com'],
      subject: 'Book a Product demo with Sarah',
      content: `<p>Hi Noah,</p>${LINK_PARAGRAPH}${SIGNATURE}`,
    })
  })

  it('escapes the names and the page title it puts in the body', () => {
    const { content } = bookingEmailDraft(
      { ...LINK, guestFirstName: '<b>Noah</b>', pageTitle: 'Q&A' },
      null,
      '',
    )
    expect(content).toContain('Hi &lt;b&gt;Noah&lt;/b&gt;,')
    expect(content).toContain('for a Q&amp;A:')
  })

  it('adds only the link to a draft the rep is writing, and keeps its subject', () => {
    const draft = {
      to: ['boss@example.com'],
      quoted: '',
      content: `<p>About the pricing</p>${SIGNATURE}`,
    }
    expect(bookingEmailDraft(LINK, draft, SIGNATURE)).toEqual({
      content: `<p>About the pricing</p>${LINK_PARAGRAPH}${SIGNATURE}`,
    })
  })

  it('adds the link at the end when the signature is not found', () => {
    const draft = { to: [], quoted: '', content: '<p>Hello</p>' }
    expect(bookingEmailDraft(LINK, draft, SIGNATURE)).toEqual({
      to: ['noah@example.com'],
      content: `<p>Hello</p>${LINK_PARAGRAPH}`,
    })
  })
})

describe('openBookingEmail', () => {
  const record = { name: 'LEAD-1', email: 'noah@example.com' }

  it("opens the record's writer with the new email", async () => {
    host.hasEmailDraft.mockReturnValue(false)
    host.request.mockResolvedValue('<p>Sarah, Acme</p>')
    await openBookingEmail('CRM Lead', record, LINK)
    expect(host.openEmail).toHaveBeenCalledWith('CRM Lead', 'LEAD-1', {
      to: ['noah@example.com'],
      subject: 'Book a Product demo with Sarah',
      content: `<p>Hi Noah,</p>${LINK_PARAGRAPH}${SIGNATURE}`,
    })
  })

  it('appends to a draft that has a body of its own', async () => {
    host.hasEmailDraft.mockReturnValue(true)
    host.getEmailDraft.mockReturnValue({
      to: ['noah@example.com'],
      quoted: '',
      content: '<p>Hello</p>',
    })
    host.request.mockResolvedValue(null)
    await openBookingEmail('CRM Lead', record, LINK)
    expect(host.openEmail).toHaveBeenCalledWith('CRM Lead', 'LEAD-1', {
      content: `<p>Hello</p>${LINK_PARAGRAPH}`,
    })
  })
})

const marks = () =>
  host.call.mock.calls.filter(([method]) => method.endsWith('.mark_shared'))

describe('useBookingInvite', () => {
  const invite = {
    name: 'INV-1',
    url: LINK.url,
    expires_on: '2027-01-04 10:00:00',
    shared_by: '',
  }

  function start(hasEmail = true, pages = [DEMO], made = [invite]) {
    host.request.mockResolvedValue(pages)
    const queue = [...made]
    host.call.mockImplementation((method) =>
      method.endsWith('.create')
        ? Promise.resolve({ ...(queue.length > 1 ? queue.shift() : queue[0]) })
        : Promise.resolve({}),
    )
    const scope = effectScope()
    const record = {
      name: 'LEAD-1',
      lead_name: 'Noah Kim',
      first_name: 'Noah',
      email: hasEmail ? 'noah@example.com' : '',
    }
    return scope.run(() => useBookingInvite('CRM Lead', record))
  }

  it('makes an invite for the first hosted page when it opens', async () => {
    const booking = start()
    expect(booking.state).toBe('loading')
    await flush()
    expect(host.request).toHaveBeenCalledWith({
      url: '/api/method/crm.api.booking_invites.hosted_pages',
      method: 'GET',
    })
    expect(host.call).toHaveBeenCalledWith('crm.api.booking_invites.create', {
      doctype: 'CRM Lead',
      name: 'LEAD-1',
      booking_page: 'demo',
    })
    expect(booking.page).toBe('demo')
    expect(booking.invite).toEqual(invite)
    expect(booking.state).toBe('ready')
  })

  it('makes a new invite when the page changes', async () => {
    const booking = start(true, [DEMO, { name: 'intro', title: 'Intro' }])
    await flush()
    booking.selectPage('intro')
    expect(booking.state).toBe('loading')
    await flush()
    expect(host.call).toHaveBeenLastCalledWith(
      'crm.api.booking_invites.create',
      expect.objectContaining({ booking_page: 'intro' }),
    )
  })

  it('picks the first page but makes no invite for a record with no email', async () => {
    const booking = start(false, [DEMO, { name: 'intro', title: 'Intro' }])
    await flush()
    expect(booking.page).toBe('demo')
    booking.selectPage('intro')
    await flush()
    expect(booking.page).toBe('intro')
    expect(host.call).not.toHaveBeenCalled()
    expect(booking.state).toBe('noEmail')
  })

  it('makes no invite when the user hosts no page', async () => {
    const booking = start(true, [])
    await flush()
    expect(host.call).not.toHaveBeenCalled()
    expect(booking.state).toBe('noPages')
  })

  it("shows the server's reason when the invite cannot be made", async () => {
    const booking = start()
    host.call.mockRejectedValue({ messages: ['Not permitted'] })
    await flush()
    expect(booking.state).toBe('error')
    expect(booking.error).toBe('Not permitted')
  })

  it('copies the link and marks the invite shared once', async () => {
    const booking = start()
    await flush()
    expect(booking.sharedBy).toBe('')
    booking.copy()
    booking.markCopied()
    await nextTick()
    expect(host.copyToClipboard).toHaveBeenCalledWith(LINK.url)
    expect(marks()).toEqual([
      ['crm.api.booking_invites.mark_shared', { name: 'INV-1' }],
    ])
    expect(booking.sharedBy).toBe('Copy')
  })

  it('keeps a link that went out by email as sent by email after a copy', async () => {
    const booking = start(true, [DEMO], [{ ...invite, shared_by: 'Email' }])
    await flush()
    booking.copy()
    await nextTick()
    expect(marks()).toEqual([])
    expect(booking.sharedBy).toBe('Email')
  })

  it('revokes after asking, then shows a new link', async () => {
    const fresh = { ...invite, name: 'INV-2', url: 'https://x/new' }
    const booking = start(
      true,
      [DEMO],
      [{ ...invite, shared_by: 'Copy' }, fresh],
    )
    await flush()
    booking.revoke()
    expect(host.call).not.toHaveBeenCalledWith(
      'crm.api.booking_invites.revoke',
      expect.anything(),
    )
    const [{ title, message, onConfirm }] = host.danger.mock.calls[0]
    expect(title).toBe('Revoke this link?')
    expect(message).toBe(
      "Noah can't book with it any more. You'll get a new link.",
    )
    await onConfirm()
    expect(host.call).toHaveBeenCalledWith('crm.api.booking_invites.revoke', {
      name: 'INV-1',
    })
    expect(host.call).toHaveBeenLastCalledWith(
      'crm.api.booking_invites.create',
      { doctype: 'CRM Lead', name: 'LEAD-1', booking_page: 'demo' },
    )
    expect(booking.invite.url).toBe('https://x/new')
    expect(booking.sharedBy).toBe('')
  })

  it('describes who the link books onto and when it expires', async () => {
    const booking = start()
    await flush()
    expect(booking.recordName).toBe('Noah Kim')
    expect(booking.guestName).toBe('Noah')
    expect(booking.expiresOn).toBe('formatted 2027-01-04 10:00:00')
    expect(booking.selectedPage).toEqual(DEMO)
  })

  it('emails the link of the picked page from the rep', async () => {
    const booking = start()
    await flush()
    host.hasEmailDraft.mockReturnValue(false)
    host.request.mockResolvedValue(null)
    await booking.sendEmail()
    expect(host.openEmail).toHaveBeenCalledWith('CRM Lead', 'LEAD-1', {
      to: ['noah@example.com'],
      subject: 'Book a Product demo with Sarah',
      content: `<p>Hi Noah,</p>${LINK_PARAGRAPH}`,
    })
  })
})

describe('recordDisplayName', () => {
  it('names a deal by its person, not its id', () => {
    expect(
      recordDisplayName({
        name: 'CRM-DEAL-2026-00048',
        first_name: 'Noah',
        last_name: 'Kim',
        organization: 'Summit',
      }),
    ).toBe('Noah Kim')
  })

  it('falls back to the organization, then the id', () => {
    expect(recordDisplayName({ name: 'D-1', organization: 'Summit' })).toBe(
      'Summit',
    )
    expect(recordDisplayName({ name: 'D-1' })).toBe('D-1')
  })
})
