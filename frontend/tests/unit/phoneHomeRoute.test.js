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
vi.mock('@/pages/Home.vue', () => page)
vi.mock('@/pages/Leads.vue', () => page)
vi.mock('@/pages/GenericPageShell.vue', () => page)
vi.mock('@/pages/GenericList.vue', () => page)

const { default: router } = await import('@/router')

describe('Home on a phone', () => {
  it('opens the app on the default view, and Home from the Menu on Home', async () => {
    window.innerWidth = 390
    await router.push('/')
    expect(router.currentRoute.value.name).not.toBe('Home')
    expect(router.currentRoute.value.path).toBe('/leads/view/list')

    await router.push({ name: 'Home' })
    expect(router.currentRoute.value.name).toBe('Home')
  })
})
