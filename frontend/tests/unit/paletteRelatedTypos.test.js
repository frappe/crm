import { beforeEach, describe, expect, it, vi } from 'vitest'

const answers = {}
const requests = []
vi.mock('frappe-ui', async (importOriginal) => ({
  ...(await importOriginal()),
  frappeRequest: vi.fn((options) => {
    requests.push(options)
    return new Promise((resolve) => {
      answers[
        `${options.url}:${options.params?.query ?? options.params?.name}`
      ] = resolve
    })
  }),
}))

const { groupCommands, matchedAlias } = await import('@/utils/commandPalette')
const { createPaletteSearch } = await import(
  '@/components/CommandPalette/paletteSearch'
)
const { correctionNote, recordCommands } = await import(
  '@/components/CommandPalette/recordRows'
)
const { createRelatedRecords } = await import(
  '@/components/CommandPalette/relatedRecords'
)

const SEARCH_RECORDS = 'crm.api.command_palette.search_records'
const RELATED = 'crm.api.command_palette.get_related_records'
const flush = () => new Promise((resolve) => setTimeout(resolve))

function answer(url, key, value) {
  answers[`${url}:${key}`](value)
  return flush()
}

const sent = (url) => requests.filter((request) => request.url === url)

function lead(title, extra = {}) {
  return { doctype: 'CRM Lead', name: title, title, lead_name: title, ...extra }
}

function contact(title) {
  return { doctype: 'Contact', name: title, title, full_name: title }
}

const titles = (commands) =>
  groupCommands(commands, 'rahul')
    .flatMap((group) => group.items)
    .map((command) => [command.title, command.note || ''])

describe('records related to the open page', () => {
  const rows = [
    lead('Rahul Gupta'),
    contact('Rahul Verma'),
    contact('Rahul Mehta'),
  ]

  it('ranks the related rows first with the note; the rest as before', () => {
    const commands = recordCommands(rows, 'rahul', {
      related: [contact('Rahul Mehta')],
      note: 'This deal',
    })
    expect(titles(commands)).toEqual([
      ['Rahul Mehta', 'This deal'],
      ['Rahul Gupta', ''],
      ['Rahul Verma', ''],
    ])
  })

  it('adds a related row the text finds that the server left out', () => {
    const commands = recordCommands(rows, 'rahul', {
      related: [contact('Rahul Shah'), contact('Priya Nair')],
      note: 'This deal',
    })
    expect(titles(commands)[0]).toEqual(['Rahul Shah', 'This deal'])
    expect(commands.map((command) => command.title)).not.toContain('Priya Nair')
  })

  it('adds at most 5 related rows in all', () => {
    const many = Array.from({ length: 12 }, (_, index) =>
      contact(`Rahul ${index}`),
    )
    const commands = recordCommands(rows, 'rahul', {
      related: many,
      note: 'This organization',
    })
    expect(commands.filter((command) => command.note)).toHaveLength(5)
    expect(commands).toHaveLength(rows.length + 5)
  })

  it('changes nothing without related rows, as on a list page', () => {
    expect(recordCommands(rows, 'rahul', { related: [] })).toEqual(
      recordCommands(rows, 'rahul'),
    )
    expect(recordCommands(rows, 'rahul').some((c) => c.rank != null)).toBe(
      false,
    )
  })
})

describe('a close spelling', () => {
  const rows = [lead('Kwame Sharma'), contact('Joseph Sharma')]

  it('ranks and marks the rows by the correction the typed text does not match', () => {
    const commands = recordCommands(rows, 'sharmma', { correction: 'sharma' })
    const listed = groupCommands(commands, 'sharmma').flatMap((g) => g.items)
    expect(listed.map((command) => command.title)).toEqual([
      'Kwame Sharma',
      'Joseph Sharma',
    ])
    expect(listed.every((command) => command.markText === 'sharma')).toBe(true)
  })

  it('shows why a row matched the correction, never the correction itself', () => {
    const row = lead('Blue Foods', {
      email: 'aisha.sharma@yahoo.com',
      corrected_query: 'sharma',
    })
    const [command] = recordCommands([row], 'sharmma', { correction: 'sharma' })
    expect(command.aliases).not.toContain('sharma')
    expect(command.keywords).not.toContain('sharma ')
    expect(matchedAlias(command, 'sharma')).toBe('aisha.sharma@yahoo.com')
  })

  it('never offers a Go to row for a correction', () => {
    const commands = recordCommands([lead('abcd')], 'abce', {
      correction: 'abcd',
    })
    expect(commands.map((command) => command.group)).toEqual(['Records'])
  })

  it('draws the note from the correction, else nothing', () => {
    expect(correctionNote('sharma').title).toBe('Showing results for "sharma"')
    expect(correctionNote(null)).toBeNull()
  })
})

describe('the correction in the search cache', () => {
  beforeEach(() => {
    requests.length = 0
  })

  it("holds a correction for its own text only, never another text's", async () => {
    const search = createPaletteSearch('typo@b.c')
    search.search('sharmma')
    await answer(SEARCH_RECORDS, 'sharmma', [
      lead('Kwame Sharma', { corrected_query: 'sharma' }),
    ])
    expect(search.correction('sharmma')).toBe('sharma')
    expect(search.records('sharmma').map((row) => row.title)).toEqual([
      'Kwame Sharma',
    ])

    // typing on, and backspacing past it, show neither its rows nor its note
    search.search('sharmmas')
    expect(search.correction('sharmmas')).toBeNull()
    expect(search.records('sharmmas')).toEqual([])
    expect(search.isSearchingRecords('sharmmas')).toBe(true)
    expect(search.records('sharm')).toEqual([])
    expect(search.correction('sharm')).toBeNull()
  })

  it('has no correction when the text found its own rows', async () => {
    const search = createPaletteSearch('typo2@b.c')
    search.search('sharma')
    await answer(SEARCH_RECORDS, 'sharma', [lead('Olga Sharma')])
    expect(search.correction('sharma')).toBeNull()
  })
})

describe('createRelatedRecords', () => {
  beforeEach(() => {
    requests.length = 0
  })

  it('asks once per record page and only for the four record types', async () => {
    const related = createRelatedRecords()
    const deal = { doctype: 'CRM Deal', name: 'CRM-DEAL-1' }
    related.load(deal)
    related.load(deal)
    related.load({ doctype: 'FCRM Note', name: 'n1' })
    related.load(null)
    expect(sent(RELATED)).toEqual([
      {
        url: RELATED,
        method: 'GET',
        params: { doctype: 'CRM Deal', name: 'CRM-DEAL-1' },
      },
    ])
    expect(related.rows(deal)).toEqual([])
    await answer(RELATED, 'CRM-DEAL-1', [contact('Rahul Mehta')])
    expect(related.rows(deal)).toEqual([contact('Rahul Mehta')])
    related.load(deal)
    expect(sent(RELATED)).toHaveLength(1)
    expect(related.rows({ doctype: 'CRM Deal', name: 'other' })).toEqual([])
  })
})
