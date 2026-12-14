// The view crumb's right-click menu (L-2) has the open view's ⋯ items, with
// the view menu's own gates: standard views fewer, managers Make Public.
import { getViewCrumbGroups } from '@/components/ContextMenu/listMenu'
import { useGenericViewMenu } from '@/composables/genericViewMenu'
import { computed, ref } from 'vue'

const host = vi.hoisted(() => ({ manager: false, views: [] }))

vi.mock('frappe-ui', async (importOriginal) => ({
  ...(await importOriginal()),
  call: vi.fn(() => Promise.resolve()),
}))
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal()),
  useRouter: () => ({ push: () => {} }),
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ isManager: () => host.manager }),
}))
vi.mock('@/stores/global', () => ({
  globalStore: () => ({ $dialog: vi.fn() }),
}))
vi.mock('@/pageFiles/views', async (importOriginal) => ({
  ...(await importOriginal()),
  getDefaultViewType: () => 'list',
}))
vi.mock('@/stores/views', () => ({
  viewsStore: () => ({
    views: { data: host.views },
    getView: (name) => host.views.find((v) => v.name === name),
    getDoctypeDefaultView: () => null,
    reload: () => Promise.resolve(),
  }),
}))

afterEach(() => {
  host.manager = false
  host.views = []
})

function crumbMenu({ viewType = 'list', viewName = null, saved = null } = {}) {
  const { menu } = useGenericViewMenu({
    doctype: 'CRM Deal',
    viewType,
    viewName,
    view: {
      savedView: ref(saved),
      isModified: ref(false),
      getViewPayload: () => ({}),
    },
    allowedViews: computed(() => ['list', 'group_by', 'kanban']),
  })
  return getViewCrumbGroups(menu).map((g) => g.items.map((i) => i.label))
}

const saved = (fields) => ({
  name: 7,
  dt: 'CRM Deal',
  label: 'Enterprise deals',
  type: 'list',
  ...fields,
})

describe('the view crumb menu (L-2)', () => {
  it('offers Duplicate on the default standard view', () => {
    expect(crumbMenu()).toEqual([['Duplicate']])
  })

  it('adds Set As Default on another standard view', () => {
    expect(crumbMenu({ viewType: 'kanban' })).toEqual([
      ['Set As Default', 'Duplicate'],
    ])
  })

  it("has a user's saved view's Edit, Pin View and Delete", () => {
    host.views = [saved({})]
    expect(crumbMenu({ viewName: 7, saved: host.views[0] })).toEqual([
      ['Set As Default', 'Duplicate', 'Edit', 'Pin View'],
      ['Delete'],
    ])
  })

  it('reads Unpin View on a pinned view, and Make Public for a manager', () => {
    host.manager = true
    host.views = [saved({ pinned: 1 })]
    expect(crumbMenu({ viewName: 7, saved: host.views[0] })).toEqual([
      ['Set As Default', 'Duplicate', 'Edit', 'Unpin View', 'Make Public'],
      ['Delete'],
    ])
  })

  it("keeps a public view's edits to managers", () => {
    host.views = [saved({ public: 1 })]
    expect(crumbMenu({ viewName: 7, saved: host.views[0] })).toEqual([
      ['Set As Default', 'Duplicate'],
    ])
    host.manager = true
    expect(crumbMenu({ viewName: 7, saved: host.views[0] })).toEqual([
      ['Set As Default', 'Duplicate', 'Edit', 'Make Private'],
      ['Delete'],
    ])
  })
})
