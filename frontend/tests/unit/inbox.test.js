import router from '@/router'
import {
  channelTab,
  emailSnippet,
  findPerson,
  foldEmails,
  fullDateTime,
  getAddressNames,
  getCallLines,
  getDefaultPaneTab,
  getInboxFilters,
  getPaneTabs,
  getRecipientSummary,
  getRecordHolders,
  getRowSenderName,
  getRowTitle,
  getSenderName,
  getSnoozeChoices,
  getSnoozeLabel,
  getSnoozedTime,
  getShownTab,
  getSnoozeTimes,
  groupEmailsBySubject,
  inboxTime,
  isReplyAll,
  itemRoute,
  oneRowPerRecord,
  recordKey,
  shortDateTime,
  threadSubject,
} from '@/utils/inbox'
import { dayjs, dayjsLocal, setConfig } from 'frappe-ui'

const filtersAt = (path) => getInboxFilters(router.resolve(path))

// a failed time-format test leaves no 12-hour clock behind
afterEach(() => {
  if (window.sysdefaults) window.sysdefaults.time_format = 'HH:mm:ss'
})

describe('Inbox route', () => {
  it('opens the Inbox folder of my items by default', () => {
    expect(filtersAt('/inbox')).toEqual({
      folder: 'Inbox',
      scope: 'me',
      user: null,
      channel: null,
      unread: null,
    })
  })

  it('reads the folder from the path and the rest from the query', () => {
    expect(
      filtersAt('/inbox/snoozed?scope=user&user=jbkdafap81&channel=WhatsApp'),
    ).toEqual({
      folder: 'Snoozed',
      scope: 'user',
      user: 'jbkdafap81',
      channel: 'WhatsApp',
      unread: null,
    })
    expect(filtersAt('/inbox/done?scope=all').folder).toBe('Done')
  })

  it('falls back to my items on an unknown scope or a teammate scope without the teammate', () => {
    expect(filtersAt('/inbox?scope=everyone').scope).toBe('me')
    expect(filtersAt('/inbox?scope=user')).toMatchObject({
      scope: 'me',
      user: null,
    })
    expect(filtersAt('/inbox?scope=all&user=x').user).toBe(null)
    expect(filtersAt('/inbox?channel=SMS').channel).toBe(null)
  })

  it('reads the open item from the path, after the folder or alone', () => {
    expect(router.resolve('/inbox/jc6uajdkn7').params).toMatchObject({
      folder: '',
      item: 'jc6uajdkn7',
    })
    expect(router.resolve('/inbox/snoozed/jc6uajdkn7').params).toMatchObject({
      folder: 'snoozed',
      item: 'jc6uajdkn7',
    })
    expect(filtersAt('/inbox/done/jc6uajdkn7?scope=all')).toMatchObject({
      folder: 'Done',
      scope: 'all',
    })
  })

  it('builds the item path and leaves it out with no item', () => {
    const at = (params) =>
      router.resolve({ name: 'Inbox', params, query: { scope: 'all' } })
        .fullPath
    expect(at({ folder: '', item: 'jc6uajdkn7' })).toBe(
      '/inbox/jc6uajdkn7?scope=all',
    )
    expect(at({ folder: 'done', item: 'jc6uajdkn7' })).toBe(
      '/inbox/done/jc6uajdkn7?scope=all',
    )
    expect(at({ folder: 'snoozed', item: '' })).toBe('/inbox/snoozed?scope=all')
  })
})

describe('oneRowPerRecord', () => {
  const row = (name, user, reference_name = 'CRM-DEAL-1') => ({
    name,
    user,
    reference_doctype: 'CRM Deal',
    reference_name,
  })

  it("keeps the newest row of a record, or the session user's own", () => {
    const rows = [
      row('a', 'rohit'),
      row('b', 'ana'),
      row('c', 'rohit', 'CRM-DEAL-2'),
      row('d', 'priya', 'CRM-DEAL-2'),
    ]
    expect(oneRowPerRecord(rows, 'ana').map((r) => r.name)).toEqual(['b', 'c'])
  })

  it('keeps one row per record when the same name is a lead and a deal', () => {
    const lead = { ...row('e', 'ana', 'X'), reference_doctype: 'CRM Lead' }
    expect(oneRowPerRecord([row('f', 'ana', 'X'), lead], 'ana')).toHaveLength(2)
  })

  it("collects each record's holders, the session user first, unassigned left out", () => {
    const rows = [
      row('a', 'rohit'),
      row('b', 'ana'),
      row('c', 'rohit'),
      row('d', null),
      row('e', 'priya', 'CRM-DEAL-2'),
      row('f', null, 'CRM-DEAL-3'),
    ]
    const copy = JSON.parse(JSON.stringify(rows))
    const holders = getRecordHolders(rows, 'ana')
    expect(holders.get(recordKey(rows[0]))).toEqual(['ana', 'rohit'])
    expect(holders.get(recordKey(rows[4]))).toEqual(['priya'])
    expect(holders.get(recordKey(rows[5]))).toBeUndefined()
    expect(rows).toEqual(copy)
  })
})

describe('itemRoute', () => {
  it("opens the record on its latest message's tab", () => {
    const item = { reference_doctype: 'CRM Deal', reference_name: 'D-1' }
    expect(itemRoute({ ...item, last_channel: 'WhatsApp' })).toMatchObject({
      name: 'Deal',
      params: { dealId: 'D-1' },
      hash: '#whatsapp',
    })
    expect(itemRoute({ ...item, last_channel: 'Call' }).hash).toBe('#calls')
    expect(
      itemRoute({
        reference_doctype: 'CRM Lead',
        reference_name: 'L-1',
        last_channel: 'Email',
      }),
    ).toMatchObject({ name: 'Lead', hash: '#emails' })
  })
})

describe('inboxTime', () => {
  const now = dayjsLocal('2026-12-16 15:00:00')
  it('shows the time today, then Yesterday, the weekday, the date', () => {
    window.sysdefaults.time_format = 'HH:mm:ss'
    expect(inboxTime('2026-12-16 10:42:00', now)).toBe('10:42')
    expect(inboxTime('2026-12-15 23:59:00', now)).toBe('Yesterday')
    expect(inboxTime('2026-12-14 09:00:00', now)).toBe('Mon')
    expect(inboxTime('2026-12-01 09:00:00', now)).toBe('Dec 1')
    expect(inboxTime('2025-12-01 09:00:00', now)).toBe('Dec 1, 2025')
    expect(inboxTime('2026-12-17 09:00:00', now)).toBe('Tomorrow')
    expect(inboxTime(null, now)).toBe('')
  })
  it("counts days in the user's time zone, not the browser's", () => {
    setConfig('systemTimezone', 'Asia/Kolkata')
    setConfig('localTimezone', 'Pacific/Kiritimati')
    try {
      const tomorrow = dayjs().tz('Pacific/Kiritimati').add(1, 'day')
      const atNine = tomorrow.format('YYYY-MM-DD') + ' 09:00:00'
      // 09:00 in Kolkata is 17:30 in Kiritimati, the same day
      expect(inboxTime(atNine)).toBe('Tomorrow')
    } finally {
      setConfig('systemTimezone', null)
      setConfig('localTimezone', null)
    }
  })
})

describe('snoozed times', () => {
  const now = dayjsLocal('2026-12-16 15:00:00')
  it('reads Until and when the row comes back, or Until reply', () => {
    window.sysdefaults.time_format = 'HH:mm:ss'
    const at = (snoozed_until) => getSnoozedTime({ snoozed_until }, now)
    expect(at('2026-12-16 18:00:00')).toBe('Until 18:00')
    expect(at('2026-12-17 09:00:00')).toBe('Until Tomorrow')
    expect(getSnoozedTime({ until_reply: 1 }, now)).toBe('Until reply')
  })
  it("labels the pane's Snooze button with the time, the day when not today", () => {
    window.sysdefaults.time_format = 'hh:mm:ss a'
    const at = (snoozed_until) => getSnoozeLabel({ snoozed_until }, now)
    expect(at('2026-12-16 18:00:00')).toBe('Until 06:00 pm')
    window.sysdefaults.time_format = 'HH:mm:ss'
    expect(at('2026-12-16 18:00:00')).toBe('Until 18:00')
    expect(at('2026-12-18 09:00:00')).toBe('Until Fri 09:00')
    expect(at('2027-01-04 09:00:00')).toBe('Until Jan 4 09:00')
    expect(getSnoozeLabel({ until_reply: 1 }, now)).toBe('Until reply')
  })
  it('writes a full date in the system time format', () => {
    window.sysdefaults.time_format = 'HH:mm:ss'
    expect(fullDateTime('2026-12-16 16:40:00')).toBe(
      'Wed, Dec 16, 2026 · 16:40',
    )
  })
  it("leaves this year's out of a short full date", () => {
    window.sysdefaults.time_format = 'HH:mm:ss'
    expect(shortDateTime('2026-12-16 16:40:00', now)).toBe(
      'Wed, Dec 16 · 16:40',
    )
    expect(shortDateTime('2025-12-16 16:40:00', now)).toBe(
      'Tue, Dec 16, 2025 · 16:40',
    )
  })
})

describe('getSnoozeTimes', () => {
  const at = (datetime) =>
    Object.fromEntries(
      getSnoozeTimes(dayjs(datetime)).map(({ key, until }) => [key, until]),
    )
  it('offers later today, tomorrow morning and next Monday morning', () => {
    // a Wednesday
    expect(at('2026-12-16 10:15:00')).toEqual({
      later: '2026-12-16 13:15:00',
      tomorrow: '2026-12-17 09:00:00',
      nextWeek: '2026-12-21 09:00:00',
    })
  })
  it('labels the choices', () => {
    expect(
      getSnoozeChoices(dayjs('2026-12-16 10:15:00')).map((c) => c.label),
    ).toEqual(['Later today', 'Tomorrow', 'Next week'])
  })
  it('leaves out later today once three hours on is tomorrow', () => {
    expect(at('2026-12-16 21:30:00').later).toBeUndefined()
  })
  it('counts next week from a Sunday and a Monday', () => {
    expect(at('2026-12-20 10:00:00').nextWeek).toBe('2026-12-21 09:00:00')
    expect(at('2026-12-21 10:00:00').nextWeek).toBe('2026-12-28 09:00:00')
  })
})

describe('pane tabs', () => {
  it('opens on the channel of the latest message', () => {
    expect(channelTab('Email')).toBe('email')
    expect(channelTab('WhatsApp')).toBe('whatsapp')
    expect(channelTab('Call')).toBe('calls')
  })

  it('opens on Email when the address names one email', () => {
    const item = { last_channel: 'Call' }
    expect(getDefaultPaneTab(item, {})).toBe('calls')
    expect(getDefaultPaneTab(item, { email: 'COMM-1' })).toBe('email')
  })

  it('has a tab per channel with a message, in fixed order', () => {
    expect(getPaneTabs({ calls: 2, email: 3, whatsapp: 0 })).toEqual([
      { value: 'email', count: 3 },
      { value: 'calls', count: 2 },
    ])
  })

  it("shows the query's tab while the record has it, else the item's, else the first", () => {
    const tabs = getPaneTabs({ email: 1, calls: 1 })
    const shown = (query, fallback, loaded = true) =>
      getShownTab({ query, fallback, tabs, loaded })
    expect(shown('calls', 'email')).toBe('calls')
    expect(shown('whatsapp', 'email')).toBe('email')
    expect(shown(undefined, 'whatsapp')).toBe('email')
    expect(shown('whatsapp', 'email', false)).toBe('whatsapp')
    expect(shown('other', 'calls', false)).toBe('calls')
    expect(getShownTab({ fallback: 'calls', tabs: [], loaded: true })).toBe(
      'calls',
    )
  })
})

describe('email threads', () => {
  const email = (key, timestamp, subject = 'Pricing') => ({
    key,
    timestamp,
    data: { subject },
  })

  it('reads Re: and Fwd: as the same thread', () => {
    expect(threadSubject('Re: RE: Fwd: Pricing ')).toBe('Pricing')
    expect(threadSubject('AW: Pricing')).toBe('Pricing')
    expect(threadSubject('Reply needed')).toBe('Reply needed')
    expect(threadSubject(null)).toBe('')
  })

  it('groups by subject, in time order, threads by their latest email', () => {
    const threads = groupEmailsBySubject([
      email('c', '2026-12-03', 'Re: pricing'),
      email('a', '2026-12-01'),
      email('b', '2026-12-02', 'Demo'),
    ])
    expect(threads.map((t) => [t.subject, t.emails.map((e) => e.key)])).toEqual(
      [
        ['Demo', ['b']],
        ['Pricing', ['a', 'c']],
      ],
    )
  })

  const emails = ['a', 'b', 'c', 'd', 'e', 'f'].map((key, i) =>
    email(key, `2026-12-0${i + 1}`),
  )
  const fold = (options = {}, thread = emails) =>
    foldEmails(thread, {
      opened: new Set(options.opened),
      folded: new Set(options.folded),
      expanded: options.expanded,
    }).map((row) =>
      row.kind === 'more'
        ? `${row.emails.length} earlier`
        : `${row.kind} ${row.email.key}`,
    )

  it('opens the latest email and folds all earlier ones into one row', () => {
    expect(fold()).toEqual(['5 earlier', 'open f'])
  })

  it('keeps a run of one folded email as a row', () => {
    expect(fold({}, emails.slice(4))).toEqual(['folded e', 'open f'])
    expect(fold({ opened: ['b'] })).toEqual([
      'folded a',
      'open b',
      '3 earlier',
      'open f',
    ])
  })

  it('folds the latest email back to a row of its own', () => {
    expect(fold({ folded: ['f'] })).toEqual(['5 earlier', 'folded f'])
  })

  it('keeps a row for an email the user folded back', () => {
    expect(fold({ folded: ['e'] })).toEqual(['4 earlier', 'folded e', 'open f'])
  })

  it('leaves every row in place when one opens in an expanded thread', () => {
    const older = ['x', 'y', 'z'].map((key, i) =>
      email(key, `2026-11-0${i + 1}`),
    )
    // as it is, after a reload with a new email, and with older ones loaded
    const reloaded = [...emails, email('g', '2026-12-07')]
    for (const thread of [emails, reloaded, [...older, ...emails]]) {
      const keys = thread.map((one) => one.key)
      for (const opened of [[], ...keys.map((key) => [key]), ['a', 'd']]) {
        const rows = foldEmails(thread, {
          opened: new Set(opened),
          expanded: true,
        })
        expect(rows.map((row) => row.key)).toEqual(keys)
        expect(
          rows.filter((row) => row.kind === 'open').map((row) => row.key),
        ).toEqual(keys.filter((key, i) => opened.includes(key) || !keys[i + 1]))
      }
    }
  })

  it('keeps the earlier row when older emails join it', () => {
    const none = { opened: new Set() }
    const [before] = foldEmails(emails.slice(2), none)
    const [after] = foldEmails(emails, none)
    expect([before.emails.length, after.emails.length]).toEqual([3, 5])
    expect(after.key).toBe(before.key)
  })

  it("folds an email's first words without the quoted reply", () => {
    expect(
      emailSnippet(
        '<p>Hi,</p><p>Thanks,  see\n you</p><div class="gmail_quote">old</div><blockquote>older</blockquote>',
      ),
    ).toBe('Hi, Thanks, see you')
    expect(emailSnippet(null)).toBe('')
  })

  it('names the recipients, the user as me', () => {
    expect(
      getAddressNames(
        '"Silva, Ana" <ana@x.com>, bo@y.com, Me <ME@z.com>',
        'me@z.com',
      ),
    ).toEqual([
      { name: 'Silva, Ana', address: 'ana@x.com' },
      { name: 'bo@y.com', address: 'bo@y.com' },
      { name: 'me', address: 'ME@z.com' },
    ])
    expect(getAddressNames('', 'me@z.com')).toEqual([])
  })

  it('sums up the recipients in a line, Cc after To', () => {
    const email = { to: 'Me <me@z.com>, Mark <mark@x.com>', cc: 'bo@y.com' }
    expect(getRecipientSummary(email, 'me@z.com')).toBe('to me, Mark, bo@y.com')
    expect(getRecipientSummary({}, 'me@z.com')).toBe('')
  })

  it('replies to all when a Reply would leave someone out', () => {
    const user = 'me@z.com'
    const from = (sender, to, cc) => ({ sender, to, cc, subject: 'Quote' })
    expect(isReplyAll(from('ana@x.com', 'Me <ME@z.com>'), user)).toBe(false)
    expect(
      isReplyAll(from('ana@x.com', 'me@z.com', 'Mark <mark@x.com>'), user),
    ).toBe(true)
    expect(isReplyAll(from('ana@x.com', 'me@z.com, mark@x.com'), user)).toBe(
      true,
    )
    // my own email: a Reply already goes to every To
    expect(isReplyAll(from('me@z.com', 'ana@x.com, bo@y.com'), user)).toBe(
      false,
    )
    expect(isReplyAll(from('me@z.com', 'ana@x.com', 'mark@x.com'), user)).toBe(
      true,
    )
    // a Bcc of my own email; names with no address
    expect(isReplyAll(from('me@z.com', 'ana@x.com'), user)).toBe(false)
    expect(
      isReplyAll({ ...from('me@z.com', 'ana@x.com'), bcc: 'bo@y.com' }, user),
    ).toBe(true)
    expect(
      isReplyAll(
        from('ana@x.com', 'undisclosed-recipients:;', 'Sales Team'),
        user,
      ),
    ).toBe(false)
    expect(isReplyAll({}, user)).toBe(false)
  })
})

describe('call lines', () => {
  const incoming = {
    type: 'Incoming',
    _caller: { label: 'Daniel Okafor' },
    _receiver: { label: 'Ana Silva' },
  }
  const outgoing = {
    type: 'Outgoing',
    _caller: { label: 'Ana Silva' },
    _receiver: { label: 'Daniel Okafor' },
  }

  it('says whom a missed call rang', () => {
    expect(getCallLines({ ...incoming, status: 'No Answer' })).toEqual({
      kind: 'Missed call',
      detail: 'rang Ana Silva',
    })
    const rangNoOne = { ...incoming, _receiver: { label: null } }
    expect(getCallLines({ ...rangNoOne, status: 'No Answer' }).detail).toBe('')
  })

  it('says who picked up or called, and for how long', () => {
    const answered = { status: 'Completed', _duration: '5m 12s' }
    expect(getCallLines({ ...incoming, ...answered })).toEqual({
      kind: 'Incoming call',
      detail: 'Ana Silva picked up · 5m 12s',
    })
    expect(getCallLines({ ...outgoing, ...answered })).toEqual({
      kind: 'Outgoing call',
      detail: 'Ana Silva called · 5m 12s',
    })
  })

  it('says how an unanswered call ended', () => {
    const detail = (call) => getCallLines(call).detail
    expect(detail({ ...outgoing, status: 'No Answer' })).toBe(
      'Ana Silva called · No one picked up',
    )
    expect(detail({ ...outgoing, status: 'Busy' })).toBe(
      'Ana Silva called · Declined',
    )
    expect(detail({ ...incoming, status: 'Failed' })).toBe('Failed')
    expect(detail({ type: 'Incoming' })).toBe('')
  })

  describe('on a deal', () => {
    const mark = { label: 'Mark Lee', contact: 'Mark Lee' }
    const none = { label: 'Unknown' }
    const from = { ...incoming, _caller: mark, from: '+919820041123' }
    const to = { ...outgoing, _receiver: mark, to: '+919820041123' }
    const answered = { status: 'Completed', _duration: '5m 12s' }
    const missed = { status: 'No Answer' }
    const detail = (call) => getCallLines(call, 'CRM Deal').detail

    it('names the contact on the other end', () => {
      expect(getCallLines({ ...from, ...missed }, 'CRM Deal')).toEqual({
        kind: 'Missed call',
        detail: 'Mark Lee rang Ana Silva',
      })
      expect(detail({ ...from, ...answered })).toBe(
        'Mark Lee called · Ana Silva picked up · 5m 12s',
      )
      expect(detail({ ...to, ...answered })).toBe(
        'Ana Silva called Mark Lee · 5m 12s',
      )
      expect(detail({ ...to, ...missed })).toBe(
        'Ana Silva called Mark Lee · No one picked up',
      )
    })

    it('shows the number when no contact has it, and leaves out what is not known', () => {
      expect(detail({ ...from, ...missed, _caller: none })).toBe(
        '+919820041123 rang Ana Silva',
      )
      expect(detail({ ...to, ...answered, _receiver: none })).toBe(
        'Ana Silva called +919820041123 · 5m 12s',
      )
      expect(detail({ ...from, ...missed, _receiver: { label: null } })).toBe(
        'Mark Lee called',
      )
      expect(detail({ ...to, ...answered, _caller: { label: null } })).toBe(
        'called Mark Lee · 5m 12s',
      )
      expect(detail({ ...from, ...missed, _caller: none, from: null })).toBe(
        'rang Ana Silva',
      )
    })

    it('leaves the customer out on a lead and for an Unmatched sender', () => {
      for (const doctype of ['CRM Lead', undefined]) {
        const lines = (call) => getCallLines(call, doctype).detail
        expect(lines({ ...from, ...missed })).toBe('rang Ana Silva')
        expect(lines({ ...to, ...answered })).toBe('Ana Silva called · 5m 12s')
      }
    })
  })
})

describe('people', () => {
  const people = [
    { full_name: 'Priya Raman', emails: ['Priya@acme.example'], phones: [] },
    { full_name: 'Meera Shah', emails: [], phones: ['+91 98200 41123'] },
  ]
  it('finds the person by email, phone or name', () => {
    expect(findPerson(people, { email: 'priya@acme.example' })).toBe(people[0])
    expect(findPerson(people, { phone: '9820041123' })).toBe(people[1])
    expect(findPerson(people, { label: 'Meera Shah' })).toBe(people[1])
    expect(findPerson(people, { email: 'x@y.com', label: 'Bo' })).toBe(null)
  })
  it("finds a deal's contact by the ID the server matched, before the number", () => {
    const contacts = [
      { contact: 'CT-1', full_name: 'Ana', emails: [], phones: ['9820041123'] },
      { contact: 'CT-2', full_name: 'Bo', emails: [], phones: ['9820041123'] },
    ]
    const who = { contact: 'CT-2', phone: '9820041123', label: 'Bo' }
    expect(findPerson(contacts, who)).toBe(contacts[1])
  })
  it("names an email's sender, the user as me", () => {
    const email = (sender, author) => ({ data: { sender }, author })
    expect(getSenderName(email('Priya <p@x.com>'), 'me@z.com')).toBe('Priya')
    expect(
      getSenderName(email('p@x.com', { fullname: 'Priya Raman' }), 'me@z.com'),
    ).toBe('Priya Raman')
    expect(getSenderName(email('Me <me@z.com>'), 'me@z.com')).toBe('me')
  })
})

describe('getRowTitle', () => {
  it("takes the sender's name when the record is titled by their address", () => {
    const row = {
      reference_doctype: 'CRM Lead',
      title: 'kevin@hill.dev',
      sender: 'Kevin@Hill.dev',
      sender_name: 'Kevin Hill',
    }
    expect(getRowTitle(row)).toBe('Kevin Hill')
    expect(getRowSenderName(row)).toBe('')
    expect(getRowTitle({ ...row, title: 'kevin' })).toBe('Kevin Hill')
  })

  it("keeps the record's title otherwise", () => {
    const lead = { reference_doctype: 'CRM Lead', sender_name: 'Kevin Hill' }
    expect(
      getRowTitle({ ...lead, title: 'kevin@hill.dev', sender: 'ana@hill.dev' }),
    ).toBe('kevin@hill.dev')
    expect(
      getRowTitle({
        ...lead,
        title: 'kevin@hill.dev',
        sender: 'kevin@hill.dev',
        sender_name: '',
      }),
    ).toBe('kevin@hill.dev')
    expect(
      getRowTitle({ ...lead, title: 'Acme', sender: 'kevin@hill.dev' }),
    ).toBe('Acme')
    expect(
      getRowTitle({
        ...lead,
        reference_doctype: 'CRM Deal',
        title: 'acme',
        sender: 'acme@acme.com',
      }),
    ).toBe('acme')
  })
})

describe('getRowSenderName', () => {
  it('names another person, not the row itself', () => {
    const row = {
      reference_doctype: 'CRM Deal',
      title: 'Acme Logistics',
      sender_name: 'Priya Raman',
    }
    expect(getRowSenderName(row)).toBe('Priya Raman')
    expect(
      getRowSenderName({
        title: 'Lucas Moreau',
        sender_name: ' lucas moreau ',
      }),
    ).toBe('')
    expect(
      getRowSenderName({ title: 'Ravi Kulkarni', sender_name: null }),
    ).toBe('')
  })
})
