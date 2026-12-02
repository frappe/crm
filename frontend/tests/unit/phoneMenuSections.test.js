import {
  currentMenuKey,
  getMenuSections,
} from '@/components/Mobile/menuSections'
import { navigationItems } from '@/utils/navigation'

const leadsIcon = navigationItems.find((item) => item.route === 'Leads').icon

describe('getMenuSections', () => {
  it('starts with the phone pages and leaves out empty view groups', () => {
    const sections = getMenuSections()
    expect(sections).toHaveLength(1)
    const keys = sections[0].tiles.map((tile) => tile.key)
    expect(keys).toContain('Leads')
    expect(keys).toContain('Dashboard')
    expect(keys).not.toContain('Calendar')
    expect(sections[0].tiles[0].to).toEqual({ name: keys[0] })
  })

  it('adds public then pinned views, with the page icon as fallback', () => {
    const publicView = {
      name: 'v1',
      label: 'Hot leads',
      route_name: 'Leads',
      type: 'list',
    }
    const pinnedView = { ...publicView, name: 'v2', icon: '🔥' }
    const [, publicSection, pinnedSection] = getMenuSections({
      publicViews: [publicView],
      pinnedViews: [pinnedView],
    })
    expect(publicSection.label).toBe('Public Views')
    expect(publicSection.tiles[0]).toMatchObject({
      key: 'v1',
      label: 'Hot leads',
      icon: leadsIcon,
      to: {
        name: 'Leads',
        params: { viewType: 'list' },
        query: { view: 'v1' },
      },
    })
    expect(pinnedSection.tiles[0].icon).toBe('🔥')
  })

  it('drops a view whose doctype has no page', () => {
    window.doctype_slugs = {}
    const sections = getMenuSections({
      pinnedViews: [{ name: 'v3', label: 'X', dt: 'Nowhere', type: 'list' }],
    })
    expect(sections).toHaveLength(1)
  })
})

describe('currentMenuKey', () => {
  it('prefers the saved view over the route name', () => {
    expect(currentMenuKey({ name: 'Leads', query: { view: 'v1' } })).toBe('v1')
    expect(currentMenuKey({ name: 'Leads', query: {} })).toBe('Leads')
  })
})
