import { nextTick, reactive, ref } from 'vue'

const LIST_URL = 'crm.api.lists.get_list_view'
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
// the user's saved standard view, if a test gives one
let standardView = null
vi.mock('@/stores/views', () => ({
  viewsStore: () => ({
    views: { promise: Promise.resolve(), data: [] },
    getView: () => standardView,
    reload: () => Promise.resolve(),
  }),
}))
vi.mock('@/stores/session', () => ({
  sessionStore: () => ({ user: 'ann@example.com' }),
}))

const { frappeRequest, toast } = await import('frappe-ui')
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
  extraFilters = ref({}),
} = {}) {
  const route = reactive({ path: '/crm/site-visit/view/list', query })
  const router = { replace: vi.fn(({ query }) => (route.query = query)) }
  const view = useGenericListView({
    doctype: doctype || `Site Visit ${++opened}`,
    viewType: 'list',
    viewName: null,
    meta: ref({ fields }),
    route,
    router,
    extraFilters,
  })
  return Object.assign(view, { route, router })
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
  standardView = null
  requests.length = 0
  calls.length = 0
  toast.error.mockClear()
})

describe('useGenericListView', () => {
  it('asks for its controls once as it opens, beside the rows', async () => {
    const urls = () => frappeRequest.mock.calls.map(([options]) => options.url)
    const before = urls().length
    await openStandardList({ doctype: 'Controls Visit' })
    expect(urls().slice(before)).toEqual([
      'crm.api.lists.ui.get_list_controls',
      LIST_URL,
    ])
  })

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
    // 1500 rows load as three pages of 500, each counting up to 1500
    expect(requests.slice(-3).map(({ params }) => params)).toMatchObject([
      { start: 0, page_length: 500, count_limit: 1500 },
      { start: 500, page_length: 500, count_limit: 1500 },
      { start: 1000, page_length: 500, count_limit: 1500 },
    ])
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

  it('draws the cached rows before the list script is ready, and loads after', async () => {
    const doctype = 'Site Visit script late'
    await openStandardList({ doctype })
    requests.length = 0
    let scriptReady
    const again = createView({ doctype })
    const init = again.init(new Promise((resolve) => (scriptReady = resolve)))
    await flush()
    expect(again.data.value.records).toEqual([])
    expect(requests).toHaveLength(0)

    scriptReady()
    await init
    expect(requests).toHaveLength(1)
  })

  it("draws a cached answer once the script's switch makes its filters match", async () => {
    const doctype = 'Site Visit switch'
    const switchOn = ref({ converted: 0 })
    const first = createView({ doctype, extraFilters: switchOn })
    await first.init()
    requests.at(-1).resolve(getResponse([{ name: 'open' }], { converted: 0 }))
    await flush()
    requests.length = 0

    // the switch's filter comes with the script, after the page opened
    const extraFilters = ref({})
    let scriptReady
    const again = createView({ doctype, extraFilters })
    const init = again.init(new Promise((resolve) => (scriptReady = resolve)))
    await flush()
    expect(again.data.value).toBe(null)

    extraFilters.value = { converted: 0 }
    await nextTick()
    expect(again.data.value.records).toEqual([{ name: 'open' }])
    expect(requests).toHaveLength(0)

    scriptReady()
    await init
    expect(requests.at(-1).params.filters).toEqual({ converted: 0 })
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

  it('turns a condition off when it is set again, whatever its case', async () => {
    const view = await openStandardList()
    view.filterBy('_liked_by', ['LIKE', '%ann@x.com%'])
    expect(view.filters.value._liked_by[1]).toBe('%ann@x.com%')
    view.filterBy('_liked_by', ['like', '%ann@x.com%'])
    expect(view.filters.value._liked_by).toBeUndefined()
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
    expect(calls[1].method).toBe('crm.api.lists.save_view')
    expect(calls[1].args).toMatchObject({
      order_by: 'creation asc',
      is_standard: true,
    })
  })

  it("creates a view from a standard view with the URL's filters", async () => {
    const view = await openStandardList({ query: { status: 'Won' } })
    expect(view.getViewPayload().filters).toEqual({ status: 'Won' })
  })

  it("opens a standard view with no URL filters on the user's saved ones", async () => {
    standardView = { filters: JSON.stringify({ status: 'Won' }) }
    const view = await openStandardList()
    expect(requests[0].params.filters).toEqual({ status: 'Won' })
    expect(view.route.query).toEqual({ status: 'Won' })
  })

  it("opens a standard view on the URL's filters over the saved ones", async () => {
    standardView = { filters: JSON.stringify({ status: 'Won' }) }
    await openStandardList({ query: { status: 'Open' } })
    expect(requests[0].params.filters).toEqual({ status: 'Open' })
  })

  it("saves a standard view's filters for the user", async () => {
    const view = await openStandardList()
    await typeStatus(view, 'Won')
    await flush()
    expect(calls).toHaveLength(1)
    expect(calls[0].args.filters).toEqual({ status: 'Won' })
  })

  it('keeps the filters when a link opens the list with none', async () => {
    const view = await openStandardList({ query: { status: 'Won' } })
    view.route.query = {}
    await nextTick()
    expect(view.filters.value).toEqual({ status: 'Won' })
    expect(view.route.query).toEqual({ status: 'Won' })
  })

  it('clears the URL with the filters', async () => {
    const view = await openStandardList({ query: { status: 'Won' } })
    view.clearFilters()
    await nextTick()
    await nextTick()
    expect(view.route.query).toEqual({})
    expect(view.filters.value).toEqual({})
  })
})
