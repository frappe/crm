import { describe, expect, it, vi } from 'vitest'

vi.mock('frappe-ui', () => ({
  call: vi.fn(),
  createResource: vi.fn(),
  getCachedResource: vi.fn(),
}))
vi.mock('@/data/document', () => ({ isDocumentDeleted: () => false }))
vi.mock('@/composables/doctypeModal', () => ({ useDoctypeModal: vi.fn() }))
vi.mock('@framework/ui/socket', () => ({ subscribeToDoc: () => () => {} }))
vi.mock('@framework/ui/components/ActivityTimeline/pagination', () => ({
  applyFirstPage: vi.fn(),
  createHistoryPagination: vi.fn(),
  createPagedSources: vi.fn(),
  isPagedRow: (row) =>
    !row.from_record &&
    (row.type === 'email' || row.data?.subtype === 'milestone'),
}))

import { getOlderPagedRows } from '@/data/recordActivities'

const email = (key, timestamp) => ({ type: 'email', key, timestamp })
const milestone = (key, timestamp) => ({
  type: 'log',
  key,
  timestamp,
  data: { subtype: 'milestone' },
})

describe('getOlderPagedRows', () => {
  const firstPage = [
    email('e3', '2026-12-05 10:00:00'),
    email('e4', '2026-12-06 10:00:00'),
  ]

  it('keeps the emails of older pages', () => {
    const loaded = [...firstPage, email('e1', '2026-12-01 10:00:00')]
    const rows = getOlderPagedRows(loaded, {
      activities: firstPage,
      has_more_emails: true,
    })
    expect(rows.map((row) => row.key)).toEqual(['e1'])
  })

  it('drops an email the new first page covers but no longer has, as after a delete', () => {
    const loaded = [...firstPage, email('gone', '2026-12-05 12:00:00')]
    const rows = getOlderPagedRows(loaded, {
      activities: firstPage,
      has_more_emails: true,
    })
    expect(rows).toEqual([])
  })

  it('drops every missing email when the first page holds them all', () => {
    const loaded = [...firstPage, email('gone', '2026-12-01 10:00:00')]
    const rows = getOlderPagedRows(loaded, {
      activities: firstPage,
      has_more_emails: false,
    })
    expect(rows).toEqual([])
  })

  it('keeps older milestones and never keeps rows of another kind', () => {
    const loaded = [
      milestone('m1', '2026-11-01 10:00:00'),
      { type: 'comment', key: 'c1', timestamp: '2026-11-02 10:00:00' },
      {
        ...email('lent', '2026-11-03 10:00:00'),
        from_record: { doctype: 'CRM Lead' },
      },
    ]
    const rows = getOlderPagedRows(loaded, {
      activities: firstPage,
      has_more_emails: true,
    })
    expect(rows.map((row) => row.key)).toEqual(['m1'])
  })
})
