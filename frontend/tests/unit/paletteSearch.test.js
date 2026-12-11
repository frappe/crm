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

const { createPaletteSearch } = await import(
  '@/components/CommandPalette/paletteSearch'
)
const { matchDoctypes, refreshSearchableDoctypes } = await import(
  '@/components/CommandPalette/searchableDoctypes'
)

const SEARCH = 'crm.api.command_palette.search'
const ACTIVITY = 'crm.api.command_palette.search_activity'
const flush = () => new Promise((resolve) => setTimeout(resolve))

function record(title, keywords = '') {
  return { doctype: 'CRM Lead', name: title, title, keywords }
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

  it('asks for records with GET, without doctypes or activity', () => {
    const search = createPaletteSearch('a@b.c')
    search.search('Sharma ')
    expect(sent(SEARCH)[0]).toMatchObject({
      method: 'GET',
      params: { query: 'sharma', include_doctypes: false },
    })
    expect(sent(SEARCH)[0].params.include_activity).toBe(false)
  })

  it("re-filters an earlier text's rows against the current text", async () => {
    const search = createPaletteSearch('a@b.c')
    search.search('sh')
    search.search('sharma')
    await answer(SEARCH, 'sh', {
      matches: [
        record('Olga Sharma'),
        record('Shaun Pike'),
        record('Kim Lee', 'kim@sharma.in'),
      ],
    })
    expect(search.records('sharma').map((row) => row.title)).toEqual([
      'Olga Sharma',
      'Kim Lee',
    ])
    expect(search.isSearchingRecords('sharma')).toBe(true)

    await answer(SEARCH, 'sharma', { matches: [record('Ravi Sharma')] })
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
  })

  it('draws recent from the last answer on reopen and asks once again', async () => {
    const search = createPaletteSearch('a@b.c')
    search.open()
    search.search('')
    await answer(SEARCH, '', { matches: [], recent: [record('Old')] })
    search.close()

    search.open()
    search.search('')
    expect(search.recent().map((row) => row.title)).toEqual(['Old'])
    expect(sent(SEARCH)).toHaveLength(2)
    await answer(SEARCH, '', { matches: [], recent: [record('New')] })
    expect(search.recent().map((row) => row.title)).toEqual(['New'])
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
