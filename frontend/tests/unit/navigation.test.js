import {
  getLandingPageItems,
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

  it('replaces the Call Logs entry with 拜访记录', () => {
    const labels = navigationItems.map((item) => item.label)
    expect(labels).not.toContain('Call Logs')
    const visit = navigationItems.find((item) => item.route === 'VisitRecords')
    expect(visit?.label).toBe('拜访记录')
  })

  it('keeps redirect-only destinations out of landing page options', () => {
    const routes = getLandingPageItems().map((item) => item.route)
    expect(routes).not.toContain('VisitRecords')
    expect(routes).toContain('Leads')
  })
})
