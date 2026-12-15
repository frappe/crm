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

  it("gives the session's controls at once while a refresh runs", async () => {
    loadListControls('LC Three')
    requests[0].resolve(CONTROLS)
    await vi.waitFor(() =>
      expect(getListControls('LC Three').data).toBeTruthy(),
    )

    // the list page refreshes on open; its script must not wait for that answer
    const refreshed = loadListControls('LC Three', { refresh: true })
    expect(requests).toHaveLength(2)
    expect(await loadListControls('LC Three')).toEqual(CONTROLS)

    const saved = { ...CONTROLS, quick_filters: ['status'] }
    requests[1].resolve(saved)
    expect(await refreshed).toEqual(saved)
    expect(await loadListControls('LC Three')).toEqual(saved)
    expect(requests).toHaveLength(2)
  })

  it('waits for the first load of the session', async () => {
    const first = loadListControls('LC Four', { refresh: true })
    let settled = false
    loadListControls('LC Four').then(() => (settled = true))
    await Promise.resolve()
    expect(settled).toBe(false)

    requests[0].resolve(CONTROLS)
    expect(await first).toEqual(CONTROLS)
    await vi.waitFor(() => expect(settled).toBe(true))
    expect(requests).toHaveLength(1)
  })
})
