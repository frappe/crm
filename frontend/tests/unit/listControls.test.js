// one get_list_controls request a list open, shared by everyone on the page
const requests = []
vi.mock('frappe-ui', async () => {
  const { createResource } = await import(
    '../../node_modules/frappe-ui/src/resources/resources.js'
  )
  const { setConfig } = await import(
    '../../node_modules/frappe-ui/src/utils/config'
  )
  setConfig(
    'resourceFetcher',
    (options) =>
      new Promise((resolve) => requests.push({ ...options, resolve })),
  )
  return { createResource }
})

const { LIST_CONTROLS_URL, getListControls, loadListControls } = await import(
  '@/data/listControls'
)

const CONTROLS = { quick_filters: null, list_scripts: [] }

describe('loadListControls', () => {
  beforeEach(() => (requests.length = 0))

  it('asks once a doctype, and callers share a running load', async () => {
    const first = loadListControls('LC One')
    const second = loadListControls('LC One')
    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({
      url: LIST_CONTROLS_URL,
      method: 'GET',
      params: { doctype: 'LC One' },
    })

    requests[0].resolve(CONTROLS)
    expect(await first).toEqual(CONTROLS)
    expect(await second).toEqual(CONTROLS)
    await loadListControls('LC One')
    expect(requests).toHaveLength(1)
    expect(getListControls('LC One').data).toEqual(CONTROLS)
  })

  it('loads again on refresh, after a load that runs', async () => {
    loadListControls('LC Two')
    const refreshed = loadListControls('LC Two', { refresh: true })
    expect(requests).toHaveLength(1)

    // the running load answers with values older than a save made meanwhile
    requests[0].resolve(CONTROLS)
    await vi.waitFor(() => expect(requests).toHaveLength(2))
    const saved = { ...CONTROLS, quick_filters: ['status'] }
    requests[1].resolve(saved)
    expect(await refreshed).toEqual(saved)
    expect(getListControls('LC Two').data).toEqual(saved)

    loadListControls('LC Two', { refresh: true })
    expect(requests).toHaveLength(3)
  })
})
