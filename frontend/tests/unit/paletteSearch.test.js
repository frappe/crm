const answers = {}
const requests = []
vi.mock('frappe-ui', () => ({
  frappeRequest: vi.fn((options) => {
    requests.push(options)
    return new Promise((resolve) => {
      answers[`${options.url}:${options.params?.query}`] = resolve
    })
  }),
}))

const { groupCommands } = await import('@/utils/commandPalette')
const { createPaletteSearch, recordContains, recordKeywords } = await import(
  '@/components/CommandPalette/paletteSearch'
)
const { readRecent, recordTitleKey, rememberRecent } = await import(
  '@/utils/recentRecords'
)
const { matchDoctypes, refreshSearchableDoctypes } = await import(
  '@/components/CommandPalette/searchableDoctypes'
)

const SEARCH = 'crm.api.command_palette.search'
const SEARCH_RECORDS = 'crm.api.command_palette.search_records'
const ACTIVITY = 'crm.api.command_palette.search_activity'
const flush = () => new Promise((resolve) => setTimeout(resolve))

function record(title, email = null) {
  return { doctype: 'CRM Lead', name: title, title, lead_name: title, email }
}

function answer(url, query, value) {
  answers[`${url}:${query}`](value)
  return flush()
}

const sent = (url) => requests.filter((request) => request.url === url)

describe('createPaletteSearch', () => {
  beforeEach(() => {
    requests.length = 0
  })

  it('asks search_records with GET for typed text', () => {
    const search = createPaletteSearch('a@b.c')
    search.search('Sharma ')
    expect(sent(SEARCH_RECORDS)).toEqual([
      {
        url: SEARCH_RECORDS,
        method: 'GET',
        params: { query: 'sharma', suggest: true },
      },
    ])
    expect(sent(SEARCH)).toHaveLength(0)
  })

  it('asks search for recent and upcoming, without doctypes or activity', () => {
    const search = createPaletteSearch('a@b.c')
    search.search('')
    expect(sent(SEARCH)[0]).toMatchObject({
      method: 'GET',
      params: { query: '', include_doctypes: false, include_activity: false },
    })
    expect(sent(SEARCH_RECORDS)).toHaveLength(0)
  })

  it("re-filters an earlier text's rows against the current text", async () => {
    const search = createPaletteSearch('a@b.c')
    search.search('sh')
    search.search('sharma')
    await answer(SEARCH_RECORDS, 'sh', [
      record('Olga Sharma'),
      record('Shaun Pike'),
      record('Kim Lee', 'kim@sharma.in'),
    ])
    expect(search.records('sharma').map((row) => row.title)).toEqual([
      'Olga Sharma',
      'Kim Lee',
    ])
    expect(search.isSearchingRecords('sharma')).toBe(true)

    await answer(SEARCH_RECORDS, 'sharma', [record('Ravi Sharma')])
    expect(search.records('sharma').map((row) => row.title)).toEqual([
      'Ravi Sharma',
    ])
    expect(search.isSearchingRecords('sharma')).toBe(false)
  })

  it('shows no records and asks nothing for a cleared or 1-letter text', () => {
    const search = createPaletteSearch('a@b.c')
    search.search('s')
    expect(search.records('s')).toEqual([])
    expect(search.records('')).toEqual([])
    expect(search.isSearchingRecords('')).toBe(false)
    expect(sent(SEARCH)).toHaveLength(0)
    expect(sent(SEARCH_RECORDS)).toHaveLength(0)
  })

  it('draws recent from the last answer on reopen and asks once again', async () => {
    const search = createPaletteSearch('reopen@b.c')
    search.open()
    search.search('')
    expect(search.recent()).toBe(null)
    const old = { ...record('Old'), used_at: 1 }
    await answer(SEARCH, '', { recent: [record('Old')], recent_items: [old] })
    search.close()

    search.open()
    search.search('')
    const titleOf = (item) => search.recent().titles.get(recordTitleKey(item))
    expect(search.recent().items.map(titleOf)).toEqual(['Old'])
    expect(sent(SEARCH)).toHaveLength(2)
    expect(JSON.parse(sent(SEARCH)[1].params.recent_names)).toEqual({
      'CRM Lead': ['Old'],
    })
    const renamed = { ...record('Old'), title: 'Renamed' }
    const fresh = { ...record('New'), used_at: 2 }
    await answer(SEARCH, '', {
      recent: [renamed, record('New')],
      recent_items: [fresh, old],
    })
    expect(search.recent().items.map(titleOf)).toEqual(['New', 'Renamed'])
  })

  it("joins the server's recent items to this browser's, newest first", async () => {
    const user = 'join@b.c'
    rememberRecent(user, { command: 'create-lead' })
    const search = createPaletteSearch(user)
    search.search('')
    await answer(SEARCH, '', {
      recent: [],
      recent_items: [
        { command: 'create-deal', used_at: 1 },
        { command: 'create-lead', used_at: 2 },
      ],
    })
    expect(search.recent().items.map((item) => item.command)).toEqual([
      'create-lead',
      'create-deal',
    ])
    expect(readRecent(user)).toHaveLength(2)
  })

  it('is loading Recent only until the first answer for no text', async () => {
    const search = createPaletteSearch('a@b.c')
    search.open()
    search.search('')
    expect(search.isLoadingRecent()).toBe(true)
    await answer(SEARCH, '', { matches: [], recent: [record('Old')] })
    expect(search.isLoadingRecent()).toBe(false)
    search.close()

    search.open()
    search.search('')
    expect(search.isLoadingRecent()).toBe(false)
  })

  it('asks for activity from 3 characters, after typing pauses', async () => {
    vi.useFakeTimers()
    try {
      const search = createPaletteSearch('a@b.c')
      search.search('ab')
      expect(search.isSearchingActivity('ab')).toBe(false)
      vi.advanceTimersByTime(300)
      expect(sent(ACTIVITY)).toHaveLength(0)

      search.search('abc')
      expect(search.isSearchingActivity('abc')).toBe(true)
      vi.advanceTimersByTime(300)
      expect(sent(ACTIVITY)).toHaveLength(1)
      expect(sent(ACTIVITY)[0]).toMatchObject({
        method: 'GET',
        params: { query: 'abc' },
      })
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('record rows', () => {
  const lead = {
    doctype: 'CRM Lead',
    name: 'CRM-LEAD-0001',
    title: 'Jane',
    lead_name: 'Jane',
    organization: 'Frappe',
    email: null,
    mobile_no: '+91 98450 12345',
  }

  it('keeps the matched values but the doctype and title as keywords', () => {
    expect(recordKeywords(lead)).toBe(
      'CRM-LEAD-0001 Jane Frappe +91 98450 12345',
    )
    const hit = {
      doctype: 'ToDo',
      name: 't1',
      title: 'Call',
      content: 'Description : call back',
    }
    expect(recordKeywords(hit)).toBe('t1 Description : call back')
  })

  it('ranks a phone match below a title match, and keeps it', () => {
    const byTitle = { doctype: 'CRM Lead', name: 'L2', title: '98450 Traders' }
    const [records] = groupCommands(
      [lead, byTitle].map((row) => ({
        id: row.name,
        title: row.title,
        keywords: recordKeywords(row),
        group: 'Records',
      })),
      '98450',
    )
    expect(records.items.map((command) => command.id)).toEqual([
      'L2',
      'CRM-LEAD-0001',
    ])
  })

  it('finds the text in the title or another matched field', () => {
    expect(recordContains(lead, 'jane')).toBe(true)
    expect(recordContains(lead, '98450')).toBe(true)
    expect(recordContains(lead, 'crm lead')).toBe(false)
  })
})

describe('matchDoctypes', () => {
  const rows = (...names) => names.map((doctype) => ({ doctype }))

  it('ranks a name that starts with the text, then a later word, then inside', () => {
    const found = matchDoctypes(
      rows('Ideal Plan', 'CRM Deal', 'Deal Element', 'Dealer', 'Contact'),
      'deal',
    )
    expect(found.map((row) => row.doctype)).toEqual([
      'Deal Element',
      'Dealer',
      'CRM Deal',
      'Ideal Plan',
    ])
  })

  it('returns at most 8, and nothing under 2 characters', () => {
    const many = rows(...Array.from({ length: 12 }, (_, i) => `Type ${i}`))
    expect(matchDoctypes(many, 'type')).toHaveLength(8)
    expect(matchDoctypes(many, 't')).toEqual([])
  })

  it('loads the list once, then again only after 5 minutes', async () => {
    const url = 'crm.api.command_palette.get_searchable_doctypes'
    // the palette tests above opened it once already
    answers[`${url}:undefined`](rows('CRM Deal'))
    await flush()
    requests.length = 0
    const start = Date.now() + 60 * 60 * 1000
    const loading = refreshSearchableDoctypes(start)
    answers[`${url}:undefined`](rows('CRM Deal'))
    await loading
    refreshSearchableDoctypes(start + 1_000)
    expect(sent(url)).toHaveLength(1)
    refreshSearchableDoctypes(start + 5 * 60 * 1000)
    expect(sent(url)).toHaveLength(2)
  })
})
