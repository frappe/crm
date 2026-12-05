import { getLandingPage } from '@/utils/landingPage'
import { visitRecordsUrl } from '@/utils/visitRecords'

describe('visitRecordsUrl', () => {
  it('points at the wekona_china page', () => {
    expect(visitRecordsUrl()).toBe('/crm-visit-records')
  })

  it('forwards the visit filters on the target route', () => {
    expect(visitRecordsUrl({ organization: 'ABC', q: '李' })).toBe(
      '/crm-visit-records?organization=ABC&q=%E6%9D%8E',
    )
  })

  it('drops parameters that belong to the page being left', () => {
    expect(visitRecordsUrl({ view: 'v1', limit: '50' })).toBe(
      '/crm-visit-records',
    )
  })

  it('takes the first value when a filter repeats', () => {
    expect(visitRecordsUrl({ q: ['a', 'b'] })).toBe('/crm-visit-records?q=a')
  })
})

describe('getLandingPage', () => {
  afterEach(() => {
    delete window.sysdefaults
  })

  it('falls back to Home for a stored redirect-only page', () => {
    window.sysdefaults = { crm_landing_page: 'VisitRecords' }
    expect(getLandingPage()).toBe('Home')
  })

  it('keeps a normal stored page', () => {
    window.sysdefaults = { crm_landing_page: 'Leads' }
    expect(getLandingPage()).toBe('Leads')
  })
})
