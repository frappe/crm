import { shallowRef } from 'vue'

const palette = await import('@/composables/useCommandPalette')
const { groupCommands } = await import('@/utils/commandPalette')
const { getPaletteHints, isCaretAtEnd } = await import(
  '@/components/CommandPalette/paletteHints'
)
const { getRecordActions, getRecordContact, joinNames } = await import(
  '@/components/CommandPalette/recordActions'
)
const people = await import('@/components/CommandPalette/peopleCommands')

const keys = (actions) => actions.map((action) => action.key)

const LEAD = {
  doctype: 'CRM Lead',
  name: 'LEAD-1',
  title: 'Kwame Sharma',
  email: 'kwame@delta.com',
  mobile_no: '+91 98450 12276',
}

const FACTS = {
  status: 'New',
  statuses: [
    { name: 'New', color: 'gray' },
    { name: 'Contacted', color: 'orange' },
  ],
  emails: { email: 'kwame@delta.com' },
  phones: { mobile_no: '+91 98450 12276' },
  _assign: ['arjun@example.com'],
  can_write: true,
  can_email: true,
}

describe("a found record's actions", () => {
  it('opens with what the search row knows, before the server answers', () => {
    expect(getRecordActions(LEAD, null)).toEqual([
      { key: 'open' },
      { key: 'new-tab' },
      { key: 'copy-email', value: 'kwame@delta.com' },
      { key: 'copy-phone', value: '+91 98450 12276' },
      { key: 'copy-link' },
    ])
  })

  it('adds assign, status, call and email once the answer allows them, in the drawn order', () => {
    const actions = getRecordActions(LEAD, FACTS, {
      canLogCall: true,
      assigneeNames: ['Arjun Mehta'],
    })
    expect(keys(actions)).toEqual([
      'open',
      'new-tab',
      'assign',
      'status',
      'log-call',
      'email',
      'copy-email',
      'copy-phone',
      'copy-link',
    ])
    expect(actions[2].value).toBe('Arjun Mehta')
    expect(actions[3].value).toBe('New')
  })

  it('hides what the user may not do', () => {
    const readOnly = {
      ...FACTS,
      can_write: false,
      statuses: [],
      can_email: false,
    }
    expect(
      keys(getRecordActions(LEAD, readOnly, { canLogCall: false })),
    ).toEqual(['open', 'new-tab', 'copy-email', 'copy-phone', 'copy-link'])
  })

  it('offers a call only on a type with calls and a phone, and copies only what is set', () => {
    const contact = {
      doctype: 'Contact',
      name: 'C-1',
      title: 'Joseph Sharma',
      email_id: 'joseph@blue.com',
    }
    const facts = {
      ...FACTS,
      emails: { email_id: 'joseph@blue.com' },
      phones: {},
    }
    expect(
      keys(getRecordActions(contact, facts, { canLogCall: true })),
    ).toEqual([
      'open',
      'new-tab',
      'assign',
      'status',
      'email',
      'copy-email',
      'copy-link',
    ])
    const noPhone = { ...FACTS, phones: {} }
    expect(
      keys(getRecordActions(LEAD, noPhone, { canLogCall: true })),
    ).not.toContain('log-call')
  })

  it('leaves Open in new tab out on a phone', () => {
    expect(keys(getRecordActions(LEAD, null, { phone: true }))).not.toContain(
      'new-tab',
    )
  })

  it("reads the email and phone from the answer's fields, else the row's own", () => {
    expect(getRecordContact({ email_id: 'a@b.c' }, null)).toEqual({
      email: 'a@b.c',
      phone: null,
    })
    expect(
      getRecordContact(LEAD, { emails: {}, phones: { phone: '123' } }),
    ).toEqual({ email: null, phone: '123' })
  })

  it('names one assignee, or the first and how many more', () => {
    expect(joinNames([])).toBe(null)
    expect(joinNames(['Arjun Mehta'])).toBe('Arjun Mehta')
    expect(joinNames(['Arjun Mehta', 'Priya Nair', 'Rohit Rao'])).toBe(
      'Arjun Mehta +2',
    )
  })
})

describe('Right arrow and the footer', () => {
  it('opens actions only with the caret at the end of the text', () => {
    const field = (value, start, end = start) => ({
      value,
      selectionStart: start,
      selectionEnd: end,
    })
    expect(isCaretAtEnd(field('', 0))).toBe(true)
    expect(isCaretAtEnd(field('sharma', 6))).toBe(true)
    expect(isCaretAtEnd(field('sharma', 3))).toBe(false)
    // a selection moves the caret first
    expect(isCaretAtEnd(field('sharma', 0, 6))).toBe(false)
  })

  it('shows → Actions for a row that has them', () => {
    const hints = (active) =>
      getPaletteHints({ active, canAsk: true, newTabKey: 'Ctrl' }).map(
        (hint) => hint.label,
      )
    expect(hints({ to: '/x', actions: { label: 'Actions' } })).toEqual([
      'Navigate',
      'Select',
      'Actions',
      'Ask Flow',
      'New tab',
      'Close',
    ])
    expect(hints({ title: 'Settings' })).not.toContain('Actions')
  })
})

describe('levels', () => {
  afterEach(() => {
    while (palette.backCommandPalette());
    palette.commandPaletteQuery.value = ''
  })

  it('a live level draws rows that land after it opened', async () => {
    const rows = shallowRef([{ id: 'open', title: 'Open' }])
    await palette.openChildren({
      title: 'Kwame Sharma',
      children: async () => [],
      live: () => rows.value,
    })
    expect(palette.commandPaletteItems.value.map((row) => row.title)).toEqual([
      'Open',
    ])
    rows.value = [...rows.value, { id: 'status', title: 'Change status' }]
    expect(palette.commandPaletteItems.value.map((row) => row.title)).toEqual([
      'Open',
      'Change status',
    ])
  })

  it('Back brings the text typed before the level back', async () => {
    palette.commandPaletteQuery.value = 'sharma'
    await palette.openChildren({
      title: 'Kwame Sharma',
      children: async () => [],
    })
    expect(palette.commandPaletteQuery.value).toBe('')
    palette.backCommandPalette()
    expect(palette.commandPaletteQuery.value).toBe('sharma')
  })
})

describe('people', () => {
  const user = (name, fields = {}) => ({
    name: `id-${name}`,
    full_name: name,
    first_name: name.split(' ')[0],
    email: `${name.split(' ')[0].toLowerCase()}@example.com`,
    role: 'Sales User',
    ...fields,
  })
  const USERS = [
    user('Priyanka Desai'),
    user('Arjun Priyadarshi'),
    user('Priya Nair', { role: 'Sales Manager' }),
    user('Rohit Rao', { email: 'priya.team@example.com' }),
    user('Kwame Sharma'),
  ]

  it('matches names first, then later words, then emails, from 2 characters', () => {
    const names = (query) =>
      people.matchPeople(USERS, query).map((match) => match.user.full_name)
    expect(names('p')).toEqual([])
    expect(names('priya')).toEqual([
      'Priya Nair',
      'Priyanka Desai',
      'Arjun Priyadarshi',
      'Rohit Rao',
    ])
    expect(people.matchPeople(USERS, 'priya').at(-1).byEmail).toBe(true)
    expect(names('zz')).toEqual([])
  })

  it('lists at most 5', () => {
    const many = Array.from({ length: 8 }, (_, i) => user(`Sam ${i}`))
    expect(people.matchPeople(many, 'sam')).toHaveLength(5)
  })

  it('draws the name, the role (the email when it matched) and ranks under records', () => {
    const rows = people.peopleRows(USERS, 'priya', () => ({}))
    expect(rows[0]).toMatchObject({
      id: 'person-id-Priya Nair',
      title: 'Priya Nair',
      group: 'People',
      value: 'Sales Manager',
      subtitle: 'User',
    })
    expect(rows.at(-1).value).toBe('priya.team@example.com')
    const record = { id: 'record', title: 'Priya Raman', group: 'Records' }
    expect(
      groupCommands([...rows, record], 'priya').map((group) => group.title),
    ).toEqual(['Records', 'People'])
  })

  it("a person's level: assign this record, their lists, then their email", () => {
    const priya = USERS[2]
    const assignee = { doctype: 'CRM Deal', isAssigned: () => false }
    const rows = people.getPersonActions(priya, {
      assignee,
      canRead: (doctype) => doctype !== 'CRM Task',
      counts: { 'CRM Lead': 38 },
    })
    expect(rows.map((row) => [row.title, row.value])).toEqual([
      ['Assign this deal to Priya', undefined],
      ['Leads assigned to Priya', '38'],
      ['Deals assigned to Priya', undefined],
      ['Copy email', 'priya@example.com'],
    ])
    const assigned = { ...assignee, isAssigned: () => true }
    expect(
      people.getPersonActions(priya, {
        assignee: assigned,
        canRead: () => true,
      })[0].title,
    ).toBe('Unassign Priya from this deal')
    expect(
      people
        .getPersonActions(priya, { canRead: () => true })
        .map((row) => row.key),
    ).toEqual(['leads', 'deals', 'tasks', 'copy-email'])
  })

  it("opens a list filtered by assignee, as the URL's filters", () => {
    const route = people.assignedListRoute('CRM Lead', 'id-Priya Nair')
    expect(route.query._assign).toBe(
      JSON.stringify(['like', '%id-Priya Nair%']),
    )
  })
})
