import { getViewCrumb } from '@/composables/genericViewMenu'

const views = {
  12: { name: 12, dt: 'CRM Deal', label: 'My Open deals', icon: '🔥' },
}
vi.mock('@/stores/views', () => ({
  viewsStore: () => ({ getView: (name) => views[name] }),
}))

describe('getViewCrumb', () => {
  it("names a saved view as the list's crumb does and links back to it", () => {
    const crumb = getViewCrumb('CRM Deal', { viewType: 'kanban', view: '12' })
    expect(crumb.label).toBe('My Open deals')
    expect(crumb.icon).toBeTypeOf('function')
    expect(crumb.route).toEqual({
      name: 'Deals',
      params: { viewType: 'kanban' },
      query: { view: '12' },
    })
  })

  it('names a standard view by its type', () => {
    const crumb = getViewCrumb('CRM Deal', { viewType: 'group_by', view: null })
    expect(crumb.label).toBe('Group By')
    expect(crumb.route).toEqual({
      name: 'Deals',
      params: { viewType: 'group_by' },
      query: {},
    })
  })

  it("gives no crumb for a view the user cannot see or another doctype's", () => {
    expect(
      getViewCrumb('CRM Deal', { viewType: 'list', view: '99' }),
    ).toBeNull()
    expect(
      getViewCrumb('CRM Lead', { viewType: 'list', view: '12' }),
    ).toBeNull()
    expect(
      getViewCrumb('CRM Deal', { viewType: 'nope', view: null }),
    ).toBeNull()
  })
})
