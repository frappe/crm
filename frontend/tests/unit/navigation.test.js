import {
  getDoctypeIcon,
  getNavigationItems,
  navigationItems,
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
    expect(mobileRoutes).not.toContain('Home')
    expect(mobileRoutes).not.toContain('Dashboard')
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
