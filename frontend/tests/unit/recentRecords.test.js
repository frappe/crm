import {
  RECENT_LIMIT,
  mergeRecent,
  readRecent,
  rememberRecent,
  rememberRoute,
  writeRecent,
} from '@/utils/recentRecords'

let user = 0
// the list is read from storage once per user, so each test is a new user
const nextUser = () => `user-${++user}@example.com`
const visit = (asUser, name, id) =>
  rememberRoute({ name, params: { [`${name.toLowerCase()}Id`]: id } }, asUser)
const keys = (items) => items.map((item) => item.command || item.name)

describe('recent items', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  const at = (ms) => vi.setSystemTime(ms)

  it('keeps opened records and run commands, newest first, each once', () => {
    const asha = nextUser()
    at(1)
    visit(asha, 'Lead', 'L-1')
    at(2)
    rememberRecent(asha, { command: 'create-lead' })
    at(3)
    visit(asha, 'Deal', 'D-1')
    at(4)
    visit(asha, 'Lead', 'L-1')
    at(5)
    visit(asha, 'Leads', 'list')
    expect(readRecent(asha)).toEqual([
      { doctype: 'CRM Lead', name: 'L-1', used_at: 4 },
      { doctype: 'CRM Deal', name: 'D-1', used_at: 3 },
      { command: 'create-lead', used_at: 2 },
    ])
  })

  it('keeps records opened on a generic record page', () => {
    const asha = nextUser()
    window.doctype_slugs = { 'site-visit': 'Site Visit' }
    rememberRoute(
      { name: 'Generic Record', params: { slug: 'site-visit', name: 'SV-1' } },
      asha,
    )
    rememberRoute(
      { name: 'Generic Record', params: { slug: 'unknown', name: 'X' } },
      asha,
    )
    expect(keys(readRecent(asha))).toEqual(['SV-1'])
  })

  it('is per user, capped at five, and stored for the next page load', () => {
    const asha = nextUser()
    for (let i = 0; i < RECENT_LIMIT + 2; i++) {
      at(i + 1)
      visit(asha, 'Lead', `L-${i}`)
    }
    expect(keys(readRecent(asha))).toEqual(['L-6', 'L-5', 'L-4', 'L-3', 'L-2'])
    expect(readRecent(nextUser())).toEqual([])
    expect(
      JSON.parse(localStorage.getItem(`crm-command-palette-recent:${asha}`)),
    ).toHaveLength(RECENT_LIMIT)
  })

  it("merges another device's list by time, keeping each side's newest", () => {
    const here = [
      { command: 'theme-dark', used_at: 9 },
      { doctype: 'CRM Lead', name: 'L-1', title: 'Asha', used_at: 5 },
      { command: 'create-lead', used_at: 2 },
    ]
    const server = [
      { command: 'create-lead', used_at: 8 },
      { doctype: 'CRM Lead', name: 'L-1', used_at: 7 },
      { command: 'settings-brand', used_at: 6 },
      { command: 'navigate-/crm/deals', used_at: 4 },
      { command: 'user-menu-availability-away', used_at: 3 },
    ]
    expect(mergeRecent(here, server)).toEqual([
      { command: 'theme-dark', used_at: 9 },
      { command: 'create-lead', used_at: 8 },
      // the newer copy takes the title the older one was opened with
      { doctype: 'CRM Lead', name: 'L-1', used_at: 7, title: 'Asha' },
      { command: 'settings-brand', used_at: 6 },
      { command: 'navigate-/crm/deals', used_at: 4 },
    ])
  })

  it('drops what is not a record or a command', () => {
    const asha = nextUser()
    writeRecent(asha, [
      { command: 'create-lead', used_at: 1 },
      { command: 5 },
      { doctype: 'CRM Lead' },
      'text',
      null,
    ])
    expect(keys(readRecent(asha))).toEqual(['create-lead'])
  })

  it('reads an old list of records with no time, in its order', () => {
    const asha = nextUser()
    localStorage.setItem(
      `crm-command-palette-recent:${asha}`,
      JSON.stringify([
        { doctype: 'CRM Lead', name: 'L-2' },
        { doctype: 'CRM Lead', name: 'L-1' },
      ]),
    )
    expect(keys(readRecent(asha))).toEqual(['L-2', 'L-1'])
  })
})
