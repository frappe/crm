const resources = {}
const saved = {}
vi.mock('frappe-ui', () => ({
  getCachedResource: (key) => resources[JSON.stringify(key)] || null,
  getLocal: async (key) => saved[key] || null,
  saveLocal: (key, data) => (saved[key] = data),
}))

beforeEach(() => {
  localStorage.clear()
  for (const store of [resources, saved])
    for (const key in store) delete store[key]
})

const { trackCachedList, updateCachedRows, removeCachedRows } = await import(
  '@/data/listCache'
)

function cacheList(key, data) {
  const resource = { data, setData: (value) => (resource.data = value) }
  resources[JSON.stringify(key)] = resource
  trackCachedList(key[1], key)
  return resource
}

const LIST_KEY = ['crm-generic-list', 'Site Visit', 'list', null]
const KANBAN_KEY = ['crm-generic-list', 'Site Visit', 'kanban', null]

describe('cached generic lists', () => {
  it("writes a saved record's values into its row, in memory and IndexedDB", () => {
    const list = cacheList(LIST_KEY, {
      records: [
        { name: 'a', status: 'Open' },
        { name: 'b', status: 'Open' },
      ],
      total: 2,
    })
    updateCachedRows('Site Visit', { name: 'a', status: 'Won', notes: 'x' })
    expect(list.data.records).toEqual([
      { name: 'a', status: 'Won' },
      { name: 'b', status: 'Open' },
    ])
    expect(saved[JSON.stringify(LIST_KEY)]).toBe(list.data)
  })

  it('drops a deleted record from list and kanban answers', () => {
    const list = cacheList(LIST_KEY, {
      records: [{ name: 'a' }, { name: 'b' }],
      total: 2,
    })
    const kanban = cacheList(KANBAN_KEY, {
      columns: [{ name: 'Open', total: 2, records: [{ name: 'a' }] }],
    })
    removeCachedRows('Site Visit', 'a')
    expect(list.data).toEqual({ records: [{ name: 'b' }], total: 1 })
    expect(kanban.data.columns[0]).toMatchObject({ total: 1, records: [] })
  })

  it('patches a list kept only in IndexedDB, as after a reload', async () => {
    trackCachedList('Site Visit', LIST_KEY)
    saved[JSON.stringify(LIST_KEY)] = { records: [{ name: 'a' }], total: 1 }
    await removeCachedRows('Site Visit', 'a')
    expect(saved[JSON.stringify(LIST_KEY)]).toEqual({ records: [], total: 0 })
  })

  it("leaves another doctype's lists alone", () => {
    const list = cacheList(LIST_KEY, { records: [{ name: 'a' }] })
    removeCachedRows('Lead', 'a')
    expect(list.data.records).toEqual([{ name: 'a' }])
  })
})
