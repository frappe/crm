import router from '@/router'

describe('VisitRecords route', () => {
  it('uses a stable view key so filter query changes do not remount the page', () => {
    const route = router.getRoutes().find((r) => r.name === 'VisitRecords')

    expect(route).toBeTruthy()
    expect(route.meta.viewKey).toBe('VisitRecords')
  })
})
