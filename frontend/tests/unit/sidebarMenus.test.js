// The app sidebar's right-click menus: each surface's items, in order, with the gates of the buttons they come from.
import { afterEach, describe, expect, it, vi } from 'vitest'

const host = vi.hoisted(() => ({
  isManager: false,
  views: {},
  route: { query: {} },
  call: null,
  dialog: null,
}))
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useRoute: () => host.route,
}))
vi.mock('frappe-ui', async (importOriginal) => ({
  ...(await importOriginal()),
  call: (...args) => host.call(...args),
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ isManager: () => host.isManager }),
}))
vi.mock('@/stores/global', () => ({
  globalStore: () => ({ $dialog: (options) => host.dialog(options) }),
}))
vi.mock('@/stores/views', () => ({
  viewsStore: () => ({
    views: { data: Object.values(host.views) },
    getView: (name) => host.views[name],
    getDoctypeDefaultView: () => null,
    reload: vi.fn(),
  }),
}))

import { singleKeysOn } from '@/composables/singleKeys'
import {
  customizeSidebarItem,
  getLinkGroups,
  getNotificationsGroups,
  getSidebarGroups,
  getSidebarSectionGroups,
  useSavedViewMenu,
} from '@/components/Layouts/sidebarMenu'

const labels = (groups) =>
  groups.map((group) => group.items.map((i) => i.label))
const customize = customizeSidebarItem(vi.fn())

afterEach(() => {
  host.isManager = false
  host.views = {}
  host.route = { query: {} }
  singleKeysOn.value = true
})

describe('a page link (S-1)', () => {
  it('opens in a new tab, copies its link, then customizes the sidebar', () => {
    const openInNewTab = vi.fn()
    const groups = getLinkGroups({
      openInNewTab,
      copyLink: vi.fn(),
      customizeItem: customize,
    })
    expect(labels(groups)).toEqual([
      ['Open in new tab', 'Copy link'],
      ['Customize sidebar'],
    ])
    groups[0].items[0].onClick()
    expect(openInNewTab).toHaveBeenCalled()
  })

  it('leaves Customize sidebar out where the sidebar cannot be customized', () => {
    const groups = getLinkGroups({ openInNewTab: vi.fn(), copyLink: vi.fn() })
    expect(labels(groups)).toEqual([['Open in new tab', 'Copy link']])
  })
})

describe('a pinned or public view link (S-2)', () => {
  const pinned = {
    name: 'v1',
    dt: 'CRM Deal',
    type: 'list',
    label: 'My deals',
    pinned: 1,
  }
  const shared = {
    ...pinned,
    name: 'v2',
    label: 'Team deals',
    pinned: 0,
    public: 1,
  }

  function viewGroups(view) {
    host.views = { v1: pinned, v2: shared }
    const { menu } = useSavedViewMenu(view.name)
    return getLinkGroups({
      openInNewTab: vi.fn(),
      copyLink: vi.fn(),
      viewOptions: menu.savedViewActions(view.name, () => {}),
      customizeItem: customize,
    })
  }

  it("has a pinned view's own actions, then Customize sidebar, then Delete in red", () => {
    const groups = viewGroups(pinned)
    expect(labels(groups)).toEqual([
      ['Open in new tab', 'Copy link'],
      ['Set As Default', 'Duplicate', 'Edit', 'Unpin View'],
      ['Customize sidebar'],
      ['Delete'],
    ])
    expect(groups[3].items[0].theme).toBe('red')
  })

  it('offers a manager Make Public on a pinned view', () => {
    host.isManager = true
    expect(labels(viewGroups(pinned))[1]).toEqual([
      'Set As Default',
      'Duplicate',
      'Edit',
      'Unpin View',
      'Make Public',
    ])
  })

  it('gives a sales user only Set As Default and Duplicate on a public view', () => {
    expect(labels(viewGroups(shared))).toEqual([
      ['Open in new tab', 'Copy link'],
      ['Set As Default', 'Duplicate'],
      ['Customize sidebar'],
    ])
  })

  it('gives a manager Edit, Make Private and Delete on a public view', () => {
    host.isManager = true
    expect(labels(viewGroups(shared))).toEqual([
      ['Open in new tab', 'Copy link'],
      ['Set As Default', 'Duplicate', 'Edit', 'Make Private'],
      ['Customize sidebar'],
      ['Delete'],
    ])
  })

  it('leaves Set As Default out for the default view', () => {
    host.views = { v1: { ...pinned, is_default: 1 } }
    const { menu } = useSavedViewMenu('v1')
    const options = menu.savedViewActions('v1', () => {})
    expect(options[0].options.map((o) => o.label)).not.toContain(
      'Set As Default',
    )
  })

  it('asks before deleting, and opens the list when the view was the open one', async () => {
    host.views = { v1: pinned }
    host.route = { query: { view: 'v1' } }
    host.call = vi.fn()
    host.dialog = vi.fn()
    const { menu } = useSavedViewMenu('v1')
    const groups = getLinkGroups({
      openInNewTab: vi.fn(),
      copyLink: vi.fn(),
      viewOptions: menu.savedViewActions('v1', () => {}),
    })
    groups.at(-1).items[0].onClick()
    expect(host.call).not.toHaveBeenCalled()
    const confirm = host.dialog.mock.calls[0][0]
    await confirm.actions[0].onClick({ close: vi.fn() })
    expect(host.call).toHaveBeenCalledWith('crm.api.lists.delete_view', {
      name: 'v1',
    })
  })
})

describe('a section title (S-3)', () => {
  it('collapses an open section, expands a closed one', () => {
    const toggle = vi.fn()
    const open = getSidebarSectionGroups(
      { collapsible: true, opened: true, toggle },
      customize,
    )
    expect(labels(open)).toEqual([['Collapse section'], ['Customize sidebar']])
    open[0].items[0].onClick()
    expect(toggle).toHaveBeenCalled()
    const closed = getSidebarSectionGroups(
      { collapsible: true, opened: false, toggle },
      customize,
    )
    expect(labels(closed)[0]).toEqual(['Expand section'])
  })

  it('has only Customize sidebar on a section that does not fold', () => {
    const groups = getSidebarSectionGroups(
      { collapsible: false, opened: true, toggle: vi.fn() },
      customize,
    )
    expect(labels(groups)).toEqual([['Customize sidebar']])
  })
})

describe("the sidebar's empty space and brand (S-4)", () => {
  it('customizes, then collapses the open sidebar with its key', () => {
    const groups = getSidebarGroups(
      { isCollapsed: false, toggle: vi.fn() },
      customize,
    )
    expect(labels(groups)).toEqual([
      ['Customize sidebar'],
      ['Collapse sidebar'],
    ])
    expect(groups[1].items[0].shortcut).toBe('BracketLeft')
  })

  it('expands a collapsed sidebar; the key hint goes with single keys', () => {
    singleKeysOn.value = false
    const groups = getSidebarGroups(
      { isCollapsed: true, toggle: vi.fn() },
      customize,
    )
    expect(labels(groups)[1]).toEqual(['Expand sidebar'])
    expect(groups[1].items[0].shortcut).toBeUndefined()
  })
})

describe('the Notifications row (S-5)', () => {
  it('marks all as read while there are notifications, as its panel does', () => {
    const markAllAsRead = vi.fn()
    const groups = getNotificationsGroups(
      { hasNotifications: true, markAllAsRead },
      customize,
    )
    expect(labels(groups)).toEqual([
      ['Mark all as read'],
      ['Customize sidebar'],
    ])
    groups[0].items[0].onClick()
    expect(markAllAsRead).toHaveBeenCalled()
    expect(
      labels(
        getNotificationsGroups(
          { hasNotifications: false, markAllAsRead },
          customize,
        ),
      ),
    ).toEqual([['Customize sidebar']])
  })
})
