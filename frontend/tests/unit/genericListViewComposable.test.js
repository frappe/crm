import { nextTick, reactive, ref } from 'vue'

const LIST_URL = 'crm.api.list_view.get_list_view'
const SUMMARY_URL = 'crm.api.list_view.get_summary_view'
const KANBAN_URL = 'crm.api.list_view.get_kanban_view'
// each list request waits until the test answers it
const requests = []
const calls = []
vi.mock('frappe-ui', async () => {
  // frappe-ui's own createResource, so the race runs through its real state
  const { createResource } = await import(
    '../../node_modules/frappe-ui/src/resources/resources.js'
  )
  const { setConfig } = await import(
    '../../node_modules/frappe-ui/src/utils/config'
  )
  const frappeRequest = vi.fn((options) => {
    if (![LIST_URL, SUMMARY_URL, KANBAN_URL].includes(options.url)) {
      return Promise.resolve({})
    }
    return new Promise((resolve, reject) =>
      requests.push({ ...options, resolve, reject }),
    )
  })
  setConfig('resourceFetcher', frappeRequest)
  return {
    createResource,
    frappeRequest,
    call: vi.fn(
      (method, args) =>
        new Promise((resolve) => calls.push({ method, args, resolve })),
    ),
    toast: { error: vi.fn() },
  }
})
// the shared stub drops every filter; these keep each one as a plain condition
vi.mock('@framework/ui/components/Filter', () => ({
  getFilterableFields: () => [],
  parseFilters: (_, wire) =>
    wire.map(([fieldname, operator, value]) => ({
      fieldname,
      operator,
      value,
    })),
  serializeFilters: (conditions) =>
    conditions.map(({ fieldname, operator, value }) => [
      fieldname,
      operator,
      value,
    ]),
}))
vi.mock('@/stores/views', () => ({
  viewsStore: () => ({
    views: { promise: Promise.resolve(), data: [] },
    getView: () => null,
    reload: () => Promise.resolve(),
  }),
}))
vi.mock('@/stores/session', () => ({
  sessionStore: () => ({ user: 'ann@example.com' }),
}))

const { toast } = await import('frappe-ui')
const { useGenericListView } = await import('@/composables/genericListView')

const COLUMNS = [{ key: 'title', label: 'Title', type: 'Data', width: '10rem' }]
const STATUS_FIELD = {
  fieldname: 'status',
  fieldtype: 'Select',
  label: 'Status',
  options: 'Open\nWon',
}
const flush = () => new Promise((resolve) => setTimeout(resolve))
let opened = 0

function getResponse(records = [], filters = {}) {
  const view = { order_by: 'modified desc', filters }
  return { records, columns: COLUMNS, view }
}

function createView({
  doctype,
  fields = [STATUS_FIELD],
  query = {},
  viewType = 'list',
} = {}) {
  return useGenericListView({
    doctype: doctype || `Site Visit ${++opened}`,
    viewType,
    viewName: null,
    meta: ref({ fields }),
    route: reactive({ path: '/crm/site-visit/view/list', query }),
    router: { replace: vi.fn() },
  })
}

async function openStandardList(options) {
  const view = createView(options)
  await view.init()
  requests.at(-1).resolve(getResponse([], requests.at(-1).params.filters))
  await flush()
  return view
}

async function typeStatus(view, value) {
  view.filterBy('status', value)
  await nextTick()
  return requests.at(-1)
}

beforeEach(() => {
  requests.length = 0
  calls.length = 0
  toast.error.mockClear()
})

describe('useGenericListView', () => {
  it('aborts the load in flight before each new one', async () => {
    const view = await openStandardList()
    view.load()
    view.load()
    expect(requests.at(-2).signal.aborted).toBe(true)
    expect(requests.at(-1).signal.aborted).toBe(false)
  })

  it('ignores a replaced request that fails after the latest answered', async () => {
    const view = await openStandardList()
    const replaced = await typeStatus(view, 'Open')
    const latest = await typeStatus(view, 'Won')

    latest.resolve(getResponse([{ name: 'won' }]))
    await flush()
    replaced.reject(new TypeError('Failed to fetch'))
    await flush()

    expect(toast.error).not.toHaveBeenCalled()
    expect(view.error.value).toBe(null)
    expect(view.data.value.records).toEqual([{ name: 'won' }])
    expect(view.loading.value).toBe(false)
  })

  it("ignores a replaced request's late answer", async () => {
    const view = await openStandardList()
    const replaced = await typeStatus(view, 'Open')
    const latest = await typeStatus(view, 'Won')

    latest.resolve(getResponse([{ name: 'won' }]))
    await flush()
    replaced.resolve(getResponse([{ name: 'open' }]))
    await flush()

    expect(view.data.value.records).toEqual([{ name: 'won' }])
  })

  it('stays loading until the latest request answers', async () => {
    const view = await openStandardList()
    const replaced = await typeStatus(view, 'Open')
    const latest = await typeStatus(view, 'Won')

    replaced.reject(new DOMException('aborted', 'AbortError'))
    await flush()
    expect(view.loading.value).toBe(true)

    latest.resolve(getResponse())
    await flush()
    expect(view.loading.value).toBe(false)
  })

  it("toasts the latest request's error", async () => {
    const view = await openStandardList()
    const latest = await typeStatus(view, 'Won')
    latest.reject(Object.assign(new Error('boom'), { messages: ['Boom'] }))
    await flush()
    expect(toast.error).toHaveBeenCalledWith('Boom')
  })

  it('loads nothing when only a column width changes', async () => {
    const view = await openStandardList()
    const loads = requests.length
    view.settings.columns = view.settings.columns.map((column) => ({
      ...column,
      width: '20rem',
    }))
    await nextTick()
    expect(requests.length).toBe(loads)
  })

  it('caps the count at 1000 and asks the exact one for the same filters', async () => {
    const view = await openStandardList({ query: { status: 'Won' } })
    expect(requests.at(-1).params.count_limit).toBe(1000)

    view.getExactTotal()
    expect(calls[0]).toMatchObject({
      method: 'frappe.client.get_count',
      args: { filters: { status: 'Won' } },
    })
    calls[0].resolve(4218)
    await flush()
    expect(view.exactTotal.value).toBe(4218)

    await typeStatus(view, 'Open')
    expect(view.exactTotal.value).toBe(null)
  })

  it('counts past the cap when more rows than the cap are loaded', async () => {
    const view = await openStandardList({ query: { status: 'Won' } })
    view.setPageSize(500)
    view.loadMore()
    view.loadMore()
    await flush()
    expect(requests.at(-1).params).toMatchObject({
      page_length: 1500,
      count_limit: 1500,
    })
  })

  it('draws the last answer at once when the page comes back, then refreshes', async () => {
    const doctype = 'Site Visit memory'
    const rows = Array.from({ length: 40 }, (_, i) => ({ name: `r${i}` }))
    const first = await openStandardList({ doctype })
    first.loadMore()
    await nextTick()
    requests.at(-1).resolve(getResponse(rows))
    await flush()
    first.saveScrollTop(320)

    const again = createView({ doctype })
    await again.init()
    expect(again.data.value.records).toEqual(rows)
    expect(again.takeScrollTop()).toBe(320)
    expect(again.takeScrollTop()).toBe(null)
    // the refresh asks for as many rows as are drawn
    expect(requests.at(-1).params.page_length).toBe(40)
    expect(again.loading.value).toBe(true)

    requests.at(-1).resolve(getResponse([{ name: 'fresh' }]))
    await flush()
    expect(again.data.value.records).toEqual([{ name: 'fresh' }])
  })

  it('draws a cached answer that arrives after the page opened', async () => {
    const doctype = 'Site Visit late cache'
    const view = createView({ doctype })
    const init = view.init()
    // IndexedDB answers a moment after the reload
    view.resource.setData(getResponse([{ name: 'cached' }]))
    await init
    await nextTick()
    expect(view.data.value.records).toEqual([{ name: 'cached' }])
    expect(view.settings.columns).toHaveLength(1)
  })

  it('draws no cached answer for other filters', async () => {
    const doctype = 'Site Visit other filters'
    await openStandardList({ doctype })
    const again = createView({ doctype, query: { status: 'Won' } })
    await again.init()
    expect(again.data.value).toBe(null)
  })

  it("keeps the shared cache out of another page's answer", async () => {
    const doctype = 'Site Visit two pages'
    const first = await openStandardList({ doctype, query: { status: 'Won' } })
    const second = createView({ doctype })
    await second.init()
    requests.at(-1).resolve(getResponse([{ name: 'all' }]))
    await flush()
    expect(second.data.value.records).toEqual([{ name: 'all' }])
    expect(first.data.value.records).toEqual([])
  })

  it('remembers the page size per doctype', async () => {
    const doctype = 'Site Visit page size'
    const first = await openStandardList({ doctype })
    first.setPageSize(100)
    expect(createView({ doctype }).pageSize.value).toBe(100)
    expect(createView().pageSize.value).toBe(20)
  })

  it('clears the filters', async () => {
    const view = await openStandardList({ query: { status: 'Won' } })
    view.clearFilters()
    expect(view.filters.value).toEqual({})
  })

  it("saves a standard view's changes one after another", async () => {
    const view = await openStandardList()
    view.settings.columns = []
    await nextTick()
    view.sort.value = [{ fieldname: 'creation', direction: 'asc' }]
    await nextTick()
    await flush()
    expect(calls).toHaveLength(1)

    calls[0].resolve({})
    await flush()
    expect(calls).toHaveLength(2)
    expect(calls[1].args.view.order_by).toBe('creation asc')
  })

  it('reads a summary with a JSON body and saves the setup it shows', async () => {
    const view = createView({ viewType: 'summary' })
    await view.init()
    const request = requests.at(-1)
    expect(request.url).toBe(SUMMARY_URL)
    expect(request.method).toBe('QUERY')
    // the first open leaves the grouping to the server
    expect(request.params.group_by).toBeUndefined()
    const setup = {
      group_by: [{ fieldname: 'status', date_unit: null }],
      values: [],
      order: null,
    }
    request.resolve({ groups: [], view: { type: 'summary', ...setup } })
    await flush()
    expect(view.settings.summary).toEqual(setup)
    expect(calls).toHaveLength(0)

    view.settings.summary = { ...setup, order: 'count desc' }
    await nextTick()
    expect(requests.at(-1).params).toMatchObject({
      group_by: 'status',
      order: 'count desc',
    })
    await flush()
    expect(calls[0].args.view).toMatchObject({
      type: 'summary',
      group_by_settings: { ...setup, order: 'count desc' },
    })
  })

  it('asks a kanban for the column total it shows and saves it', async () => {
    const view = createView({ viewType: 'kanban' })
    await view.init()
    const request = requests.at(-1)
    expect(request.url).toBe(KANBAN_URL)
    // {} is no total, so a saved view's own cannot fill in
    expect(request.params.column_total).toEqual({})
    request.resolve({
      columns: [{ name: 'Open', count: 0, total: 0, records: [] }],
      column_total: null,
      view: { column_field: 'status', title_field: 'name', card_fields: [] },
    })
    await flush()

    const total = { function: 'sum', fieldname: 'amount' }
    view.settings.columnTotal = total
    await nextTick()
    expect(requests.at(-1).params.column_total).toEqual(total)
    await flush()
    expect(calls[0].args.view.group_by_settings).toEqual({
      column_total: total,
    })
  })

  it("creates a view from a standard view with the URL's filters", async () => {
    const view = await openStandardList({ query: { status: 'Won' } })
    expect(view.getNewViewPayload().filters).toEqual({ status: 'Won' })
    // a standard view's own save leaves them in the URL
    expect(view.getViewPayload().filters).toEqual({})
  })
})
