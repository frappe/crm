import {
  getDoctypeIcon,
  getNavigationItems,
  getSidebarSections,
  isNewTabClick,
  navigationItems,
  sectionIcon,
  shownLinks,
} from '@/utils/navigation'

describe('navigationItems', () => {
  it('uses unique route names', () => {
    const routes = navigationItems.map((item) => item.route)
    expect(new Set(routes).size).toBe(routes.length)
  })

  it('omits desktop-only destinations on mobile', () => {
    const mobileRoutes = getNavigationItems({ mobile: true }).map(
      (item) => item.route,
    )
    expect(mobileRoutes).toContain('Home')
    expect(mobileRoutes).toContain('Dashboard')
    expect(mobileRoutes).not.toContain('Calendar')
    expect(mobileRoutes).toContain('Leads')
  })
})

describe('getDoctypeIcon', () => {
  it("gives the icon of the sidebar item that opens the doctype's list", () => {
    const leads = navigationItems.find((item) => item.route === 'Leads')
    expect(getDoctypeIcon('CRM Lead')).toBe(leads.icon)
  })

  it('gives nothing for a doctype with no sidebar item', () => {
    window.doctype_slugs = { 'site-visit': 'Site Visit' }
    expect(getDoctypeIcon('Site Visit')).toBeUndefined()
    expect(getDoctypeIcon('Data Import')).toBeUndefined()
  })
})

describe('sectionIcon', () => {
  it("gives a section's own icon first", () => {
    expect(sectionIcon({ key: 'public_views', icon: 'star' })).toBe('star')
  })

  it('gives Public and Pinned Views their own, and other sections a folder', () => {
    expect(sectionIcon({ key: 'public_views' })).toBe('globe')
    expect(sectionIcon({ key: 'pinned_views', icon: '' })).toBe('pin')
    expect(sectionIcon({ key: '12bba25256', type: 'Section Break' })).toBe(
      'folder',
    )
  })
})

describe('shownLinks', () => {
  const section = { views: [{ key: 'a' }, { key: 'b' }, { key: 'c' }] }

  it('shows every page of an open section', () => {
    expect(shownLinks(section, true, 'b')).toEqual(section.views)
  })

  it('keeps only the current page of a closed section', () => {
    expect(shownLinks(section, false, 'b')).toEqual([{ key: 'b' }])
    expect(shownLinks(section, false, 'x')).toEqual([])
  })
})

describe('isNewTabClick', () => {
  it('is true for modified and middle clicks only', () => {
    expect(isNewTabClick({ button: 0 })).toBe(false)
    expect(isNewTabClick({ metaKey: true })).toBe(true)
    expect(isNewTabClick({ ctrlKey: true })).toBe(true)
    expect(isNewTabClick({ button: 1 })).toBe(true)
  })
})

describe('getSidebarSections', () => {
  it('keys a saved view as a string, as the route holds it in ?view=', () => {
    const items = [
      { type: 'View Section', key: 'public_views', label: 'Public Views' },
    ]
    const views = {
      getView: () => null,
      getPublicViews: () => [
        { name: 12, label: 'Hot leads', route_name: 'Leads', type: 'list' },
      ],
      getPinnedViews: () => [],
    }
    const [section] = getSidebarSections(items, views)
    expect(section.views[0].key).toBe('12')
  })

  const chats = {
    type: 'View Section',
    key: 'chats',
    label: 'Chats',
    collapsible: 1,
    keep_closed: 1,
  }
  const store = {
    getView: () => null,
    getPublicViews: () => [],
    getPinnedViews: () => [],
  }

  it('leaves out a View Section that nothing fills', () => {
    expect(getSidebarSections([chats], store)).toEqual([])
  })

  it('keeps a filled section that has only an action, and does not let it open', () => {
    const action = { key: 'Chat', label: 'New chat' }
    const fills = { chats: () => ({ views: [], action, collapsible: false }) }
    const [section] = getSidebarSections([chats], store, { fills })
    expect(section).toMatchObject({
      key: 'chats',
      name: 'Chats',
      action,
      collapsible: false,
    })
  })

  it('draws a filled section as its row says: closed, and open to the user', () => {
    const fills = { chats: () => ({ views: [{ key: 'chat:a1' }] }) }
    const [section] = getSidebarSections([chats], store, { fills })
    expect(section).toMatchObject({ collapsible: true, opened: false })
    const [fixed] = getSidebarSections([{ ...chats, collapsible: 0 }], store, {
      fills,
    })
    expect(fixed).toMatchObject({ collapsible: false, opened: true })
  })
})
