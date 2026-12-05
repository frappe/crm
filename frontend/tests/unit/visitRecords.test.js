import { visitRecordsUrl } from '@/utils/visitRecords'

describe('visitRecordsUrl', () => {
  it('points at the wekona_china page', () => {
    expect(visitRecordsUrl()).toBe('/crm-visit-records')
  })

  it('carries the search string through', () => {
    expect(visitRecordsUrl('?organization=ABC')).toBe(
      '/crm-visit-records?organization=ABC',
    )
  })
})
