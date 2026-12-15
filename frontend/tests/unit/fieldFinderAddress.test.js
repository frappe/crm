import { beforeEach, describe, expect, it, vi } from 'vitest'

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
vi.mock('@/pages/GenericRecord.vue', () => page)
vi.mock('@/pages/GenericList.vue', () => page)

const { default: router } = await import('@/router')
const finder = await import('@/composables/fieldFinder')
const { isLayerHash } = await import('@/utils/layerHash')
const { parseActivityHash } = await import('@/utils/activityHash')

let list = ''
const path = () => router.currentRoute.value.fullPath.replace(list, 'LIST')

beforeEach(async () => {
  list = `/leads/view/list?test=${Math.random().toString(36).slice(2)}`
  await router.push(list + '#activity')
})

describe('the field finder address', () => {
  it('is a layer hash, never a tab', () => {
    expect(isLayerHash('#find-field')).toBe(true)
    expect(parseActivityHash('#find-field')).toEqual({ tab: '', anchor: '' })
  })

  it('opens and closes in place, giving the tab its hash back', async () => {
    const length = history.length
    await finder.openFieldFinder()
    expect(path()).toBe('LIST#find-field')
    expect(finder.isFieldFinderOpen.value).toBe(true)
    await finder.closeFieldFinder()
    expect(path()).toBe('LIST#activity')
    expect(finder.isFieldFinderOpen.value).toBe(false)
    expect(history.length).toBe(length)
  })

  it('toggles', async () => {
    await finder.toggleFieldFinder()
    expect(finder.isFieldFinderOpen.value).toBe(true)
    await finder.toggleFieldFinder()
    expect(path()).toBe('LIST#activity')
  })

  it('opens from a loaded address and closes to no hash', async () => {
    await router.replace(list + '#find-field')
    expect(finder.isFieldFinderOpen.value).toBe(true)
    await finder.closeFieldFinder()
    expect(path()).toBe('LIST')
  })
})
