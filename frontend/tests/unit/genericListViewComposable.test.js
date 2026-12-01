import { nextTick, reactive, ref } from 'vue'

const LIST_URL = 'crm.api.list_view.get_list_view'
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
    if (options.url !== LIST_URL) return Promise.resolve({})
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

function getResponse(records = []) {
  return { records, columns: COLUMNS, view: { order_by: 'modified desc' } }
}

function createView({ doctype, fields = [STATUS_FIELD], query = {} } = {}) {
  return useGenericListView({
    doctype: doctype || `Site Visit ${++opened}`,
    viewType: 'list',
    viewName: null,
    meta: ref({ fields }),
    route: reactive({ path: '/crm/site-visit/view/list', query }),
    router: { replace: vi.fn() },
  })
}

async function openStandardList(options) {
  const view = createView(options)
  await view.init()
  requests.at(-1).resolve(getResponse())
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
    expect(view.resource.error).toBe(null)
    expect(view.resource.data.records).toEqual([{ name: 'won' }])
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

    expect(view.resource.data.records).toEqual([{ name: 'won' }])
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
    const first = await openStandardList({ doctype })
    first.loadMore()
    await nextTick()
    requests.at(-1).resolve(getResponse([{ name: 'a' }, { name: 'b' }]))
    await flush()
    first.saveScrollTop(320)

    const again = createView({ doctype })
    await again.init()
    expect(again.resource.data.records).toEqual([{ name: 'a' }, { name: 'b' }])
    expect(again.takeScrollTop()).toBe(320)
    expect(again.takeScrollTop()).toBe(null)
    // the refresh asks for as many rows as were shown
    expect(requests.at(-1).params.page_length).toBe(40)
  })

  it('draws no remembered answer for other filters', async () => {
    const doctype = 'Site Visit other filters'
    await openStandardList({ doctype })
    const again = createView({ doctype, query: { status: 'Won' } })
    await again.init()
    expect(again.resource.data).toBe(null)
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

  it("creates a view from a standard view with the URL's filters", async () => {
    const view = await openStandardList({ query: { status: 'Won' } })
    expect(view.getNewViewPayload().filters).toEqual({ status: 'Won' })
    // a standard view's own save leaves them in the URL
    expect(view.getViewPayload().filters).toEqual({})
  })
})
