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
const palette = await import('@/composables/useCommandPalette')
const { isLayerHash, isSearchHash, withLayerHash } = await import(
  '@/utils/layerHash'
)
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

describe('layer hashes', () => {
  it('tells the search and settings hashes from tabs and rows', () => {
    expect(isSearchHash('#search')).toBe(true)
    expect(isSearchHash('#searches')).toBe(false)
    expect(isLayerHash('#search')).toBe(true)
    expect(isLayerHash('#settings/brand')).toBe(true)
    expect(isLayerHash('#activity')).toBe(false)
    expect(isLayerHash('')).toBe(false)
  })

  it('reads no tab or row from a layer hash', () => {
    expect(parseActivityHash('#search')).toEqual({ tab: '', anchor: '' })
    expect(parseActivityHash('#emails')).toEqual({
      tab: 'emails',
      anchor: 'emails',
    })
  })

  it('keeps a layer hash on a guard redirect only', () => {
    const redirect = { name: 'Leads' }
    expect(withLayerHash({ hash: '#search' }, redirect)).toEqual({
      name: 'Leads',
      hash: '#search',
    })
    expect(withLayerHash({ hash: '#settings/brand' }, redirect)).toEqual({
      name: 'Leads',
      hash: '#settings/brand',
    })
    expect(withLayerHash({ hash: '#emails' }, redirect)).toEqual(redirect)
    expect(withLayerHash({ hash: '#search' }, undefined)).toBe(undefined)
    expect(withLayerHash({ hash: '#search' }, false)).toBe(false)
  })
})

describe('Search by address', () => {
  it('opens over the current route and Back closes it', async () => {
    await palette.openCommandPalette()
    expect(path()).toBe('LIST#search')
    expect(palette.commandPaletteOpen.value).toBe(true)

    await goBack()
    expect(path()).toBe('LIST')
    expect(palette.commandPaletteOpen.value).toBe(false)
  })

  it('survives the redirect of a generic route', async () => {
    await router.push('/site-visit#search')
    expect(path()).toBe('/site-visit/view/list#search')
    expect(palette.commandPaletteOpen.value).toBe(true)
  })

  it('closes back onto its opener, so Back does not reopen it', async () => {
    await palette.openCommandPalette()
    await palette.closeCommandPalette()
    expect(path()).toBe('LIST')
    expect(history.state.forward).toContain('#search')
  })

  it('closes in place on a loaded search address', async () => {
    await router.replace(list + '#search')
    await palette.closeCommandPalette()
    expect(path()).toBe('LIST')
    expect(history.state.forward ?? '').not.toContain('#search')
  })

  it('goes back past a phone layer over it', async () => {
    await palette.openCommandPalette()
    history.pushState({ ...history.state, backClose: ['flow-answer'] }, '')
    await palette.closeCommandPalette()
    expect(path()).toBe('LIST')
    expect(history.state.backClose ?? []).toEqual([])
  })

  it('closes through the open flag, as the dialog does', async () => {
    await palette.openCommandPalette()
    palette.commandPaletteOpen.value = false
    await palette.closeCommandPalette()
    expect(path()).toBe('LIST')
  })

  it('runs a command once the address has left Search', async () => {
    await palette.openCommandPalette()
    let seen = null
    await palette.runCommandPaletteItem({
      id: 'copy',
      perform: () => (seen = router.currentRoute.value.hash),
    })
    expect(seen).toBe('')
    expect(path()).toBe('LIST')
  })

  it('runs no second command while it closes', async () => {
    await palette.openCommandPalette()
    const perform = vi.fn()
    const first = palette.runCommandPaletteItem({ id: 'a', perform })
    await palette.runCommandPaletteItem({ id: 'b', perform })
    await first
    expect(perform).toHaveBeenCalledTimes(1)
  })

  it('never runs a greyed row, and stays open', async () => {
    await palette.openCommandPalette()
    const perform = vi.fn()
    await palette.runCommandPaletteItem({ id: 'off', disabled: true, perform })
    expect(perform).not.toHaveBeenCalled()
    expect(path()).toBe('LIST#search')
  })

  it('keeps Search open for a command that asks to', async () => {
    await palette.openCommandPalette()
    const perform = vi.fn()
    await palette.runCommandPaletteItem({ id: 'ask', keepOpen: true, perform })
    expect(perform).toHaveBeenCalled()
    expect(path()).toBe('LIST#search')
  })
})
