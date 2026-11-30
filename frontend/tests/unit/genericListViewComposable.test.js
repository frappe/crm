import { nextTick, reactive, ref } from 'vue'

const resource = { reload: vi.fn(() => Promise.resolve()), abort: vi.fn() }
let resourceOptions = null
const calls = []
vi.mock('frappe-ui', () => ({
  createResource: (options) => {
    if (options.url !== 'crm.api.list_view.get_list_view') {
      return { promise: Promise.resolve(), data: null }
    }
    resourceOptions = options
    return resource
  },
  // each call waits until the test resolves it
  call: vi.fn(
    (method, args) =>
      new Promise((resolve) => calls.push({ method, args, resolve })),
  ),
  toast: { error: vi.fn() },
}))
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

const { useGenericListView } = await import('@/composables/genericListView')

const COLUMNS = [{ key: 'title', label: 'Title', type: 'Data', width: '10rem' }]
const flush = () => new Promise((resolve) => setTimeout(resolve))

async function openStandardList({ fields = [], query = {} } = {}) {
  const view = useGenericListView({
    doctype: 'Site Visit',
    viewType: 'list',
    viewName: null,
    meta: ref({ fields }),
    route: reactive({ path: '/crm/site-visit/view/list', query }),
    router: { replace: vi.fn() },
  })
  await view.init()
  resourceOptions.onSuccess({
    records: [],
    columns: COLUMNS,
    view: { order_by: 'modified desc' },
  })
  await nextTick()
  return view
}

beforeEach(() => {
  calls.length = 0
  resource.reload.mockClear()
  resource.abort.mockClear()
})

describe('useGenericListView', () => {
  it('aborts the load in flight before each new one', async () => {
    const view = await openStandardList()
    view.load()
    view.load()
    expect(resource.abort).toHaveBeenCalledTimes(2)
  })

  it('loads nothing when only a column width changes', async () => {
    const view = await openStandardList()
    const loads = resource.reload.mock.calls.length
    view.settings.columns = view.settings.columns.map((column) => ({
      ...column,
      width: '20rem',
    }))
    await nextTick()
    expect(resource.reload.mock.calls.length).toBe(loads)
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
    const view = await openStandardList({
      fields: [
        {
          fieldname: 'status',
          fieldtype: 'Select',
          label: 'Status',
          options: 'Open\nWon',
        },
      ],
      query: { status: 'Won' },
    })
    expect(view.getNewViewPayload().filters).toEqual({ status: 'Won' })
    // a standard view's own save leaves them in the URL
    expect(view.getViewPayload().filters).toEqual({})
  })
})
