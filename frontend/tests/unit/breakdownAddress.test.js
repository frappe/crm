vi.mock('@/stores/session', () => ({
  sessionStore: () => ({ isLoggedIn: true, user: 'sales@example.com' }),
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    users: { fetched: true, promise: Promise.resolve() },
    isCrmUser: () => true,
    getUser: () => ({ full_name: 'Sales User', name: 'sales@example.com' }),
  }),
}))
vi.mock('@/stores/views', () => ({
  viewsStore: () => ({
    views: { promise: Promise.resolve(), data: [] },
    standardViews: { value: {} },
    getDefaultView: () => null,
    getDoctypeDefaultView: () => null,
  }),
}))
const page = { default: { render: () => null } }
vi.mock('@/pages/Leads.vue', () => page)
vi.mock('@/pages/GenericPageShell.vue', () => page)
vi.mock('@/pages/GenericRecord.vue', () => page)
vi.mock('@/pages/GenericList.vue', () => page)

const { default: router } = await import('@/router')
const { breakdownOpen, closeBreakdown, openBreakdown } = await import(
  '@/composables/breakdown'
)
const { isLayerHash } = await import('@/utils/layerHash')
const { parseActivityHash } = await import('@/utils/activityHash')

// each test starts on its own list URL, so no entry from an earlier test matches
let list = ''
const path = () => router.currentRoute.value.fullPath.replace(list, 'LIST')
// Back resolves when the router has handled the popstate
const goBack = () =>
  new Promise((resolve) => {
    const stop = router.afterEach(() => (stop(), resolve()))
    router.back()
  })

beforeEach(async () => {
  window.doctype_slugs = { 'site-visit': 'Site Visit' }
  list = `/leads/view/list?test=${Math.random().toString(36).slice(2)}`
  await router.push(list)
})

describe('Breakdown by address', () => {
  it('is a layer hash, never a tab', () => {
    expect(isLayerHash('#breakdown')).toBe(true)
    expect(parseActivityHash('#breakdown')).toEqual({ tab: '', anchor: '' })
  })

  it('opens over the current list and Back closes it', async () => {
    await openBreakdown()
    expect(path()).toBe('LIST#breakdown')
    expect(breakdownOpen.value).toBe(true)

    await goBack()
    expect(path()).toBe('LIST')
    expect(breakdownOpen.value).toBe(false)
  })

  it('opens from a link, through the redirect of a generic route', async () => {
    await router.push('/site-visit#breakdown')
    expect(path()).toBe('/site-visit/view/list#breakdown')
    expect(breakdownOpen.value).toBe(true)
  })

  it('closes back onto its opener, so Back does not reopen it', async () => {
    await openBreakdown()
    breakdownOpen.value = false
    await closeBreakdown()
    expect(path()).toBe('LIST')
    expect(history.state.forward).toContain('#breakdown')
  })

  it('closes in place on a loaded breakdown address', async () => {
    await router.replace(list + '#breakdown')
    await closeBreakdown()
    expect(path()).toBe('LIST')
    expect(history.state.forward ?? '').not.toContain('#breakdown')
  })

  it('goes back past the setup sheet over it on a phone', async () => {
    await openBreakdown()
    history.pushState({ ...history.state, backClose: ['setup'] }, '')
    await closeBreakdown()
    expect(path()).toBe('LIST')
    expect(history.state.backClose ?? []).toEqual([])
  })

  it('has left the hash once a row click closes it, so the filters land on the list', async () => {
    await openBreakdown()
    await closeBreakdown()
    await router.replace({
      query: { ...router.currentRoute.value.query, status: 'Open' },
      hash: router.currentRoute.value.hash,
    })
    expect(path()).toBe('LIST&status=Open')
  })
})
