import { beforeEach, describe, expect, it, vi } from 'vitest'

const users = vi.hoisted(() => ({ fetched: false, promise: null }))
const access = vi.hoisted(() => ({ isCrmUser: true }))
const failStartup = vi.hoisted(() => vi.fn())

vi.mock('@/utils/startup', () => ({ failStartup, endStartup: vi.fn() }))
const session = vi.hoisted(() => ({
  isLoggedIn: true,
  user: 'sales@example.com',
}))
vi.mock('@/stores/session', () => ({ sessionStore: () => session }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    users,
    isCrmUser: () => access.isCrmUser,
    getUser: () => ({ full_name: 'Sales User', name: 'sales@example.com' }),
  }),
}))
vi.mock('@/stores/views', () => ({
  viewsStore: () => ({ views: { promise: Promise.resolve(), data: [] } }),
}))
vi.mock('@/pages/Home.vue', () => ({ default: { render: () => null } }))

async function loadRouter() {
  vi.resetModules()
  return (await import('@/router')).default
}

describe('the first page', () => {
  beforeEach(() => {
    failStartup.mockClear()
    window.innerWidth = 1280
    access.isCrmUser = true
    session.isLoggedIn = true
  })

  it('goes to the login page without showing Retry', async () => {
    session.isLoggedIn = false
    const router = await loadRouter()
    await router.push('/')
    expect(failStartup).not.toHaveBeenCalled()
  })

  it('opens without waiting for the users list', async () => {
    users.promise = new Promise(() => {})
    const router = await loadRouter()
    await router.push('/')
    expect(router.currentRoute.value.name).toBe('Home')
    expect(failStartup).not.toHaveBeenCalled()
  })

  it('shows Retry when access is unknown and the users list fails', async () => {
    access.isCrmUser = false
    const router = await loadRouter()
    users.promise = Promise.reject(new Error('offline'))
    await router.push('/')
    expect(router.currentRoute.value.name).toBeUndefined()
    expect(failStartup).toHaveBeenCalledOnce()
  })

  it('shows Retry when the page does not download', async () => {
    const router = await loadRouter()
    router.addRoute({
      path: '/broken',
      component: () => Promise.reject(new Error('no chunk')),
    })
    await expect(router.push('/broken')).rejects.toThrow('no chunk')
    expect(failStartup).toHaveBeenCalledOnce()
  })
})
