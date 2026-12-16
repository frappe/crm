import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('frappe-ui', () => ({ call: vi.fn() }))

import { call } from 'frappe-ui'
import {
  createLentEmailPaging,
  isOlderLentEmail,
  withLentEmailPaging,
} from '@/data/lentEmails'

const lead = { doctype: 'CRM Lead', name: 'CRM-LEAD-1' }
const lent = (key, timestamp, record = lead) => ({
  type: 'email',
  key: `${record.doctype}:${record.name}:${key}`,
  timestamp,
  from_record: record,
})
const own = (key, timestamp) => ({ type: 'email', key, timestamp })

describe('createLentEmailPaging', () => {
  beforeEach(() => call.mockReset())

  it('makes no request when no record lends more emails', async () => {
    const timeline = { data: [lent('e2', '2026-12-02')] }
    const paging = createLentEmailPaging(timeline)
    paging.applyFirstPage({ activities: timeline.data, more_emails_from: [] })

    await paging.fetchNextPage()

    expect(paging.hasNextPage.value).toBe(false)
    expect(call).not.toHaveBeenCalled()
  })

  it('loads the next emails of a lending record from the count it lent so far', async () => {
    const timeline = {
      data: [
        own('d1', '2026-12-05'),
        lent('e3', '2026-12-03'),
        lent('e2', '2026-12-02'),
      ],
    }
    const paging = createLentEmailPaging(timeline)
    paging.applyFirstPage({ more_emails_from: [lead] })
    call.mockResolvedValue({
      activities: [{ type: 'email', key: 'e1', timestamp: '2026-12-01' }],
      has_more_emails: false,
    })

    await paging.fetchNextPage()

    expect(call).toHaveBeenCalledWith(
      'frappe.desk.form.activity.get_more_email_activities',
      { ...lead, start: 2 },
    )
    expect(timeline.data.at(-1)).toEqual(lent('e1', '2026-12-01'))
    expect(paging.hasNextPage.value).toBe(false)
  })

  it('keeps its own state once paged, as page one no longer counts', async () => {
    const paging = createLentEmailPaging({ data: [] })
    paging.applyFirstPage({ more_emails_from: [lead] })
    call.mockResolvedValue({ activities: [], has_more_emails: false })
    await paging.fetchNextPage()

    paging.applyFirstPage({ more_emails_from: [lead] })

    expect(paging.hasNextPage.value).toBe(false)
  })

  it('counts a lent email as paged only while its record has more', () => {
    const paging = createLentEmailPaging({ data: [] })
    const row = lent('e1', '2026-12-01')
    expect(paging.isPagedRow(row)).toBe(false)
    paging.applyFirstPage({ more_emails_from: [lead] })
    expect(paging.isPagedRow(row)).toBe(true)
  })
})

describe('withLentEmailPaging', () => {
  it('pages the feed and the lent emails with one control', () => {
    call.mockResolvedValue({ activities: [], has_more_emails: false })
    const paginate = {
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
      isPagedRow: () => false,
      loadMore: { position: 'inline' },
    }
    const lentEmails = createLentEmailPaging({ data: [] })
    lentEmails.applyFirstPage({ more_emails_from: [lead] })
    const combined = withLentEmailPaging(paginate, lentEmails)

    combined.fetchNextPage()

    expect(combined.hasNextPage).toBe(true)
    expect(paginate.fetchNextPage).toHaveBeenCalled()
    expect(combined.loadMore).toEqual({ position: 'inline' })
  })
})

describe('isOlderLentEmail', () => {
  const firstPage = [lent('e3', '2026-12-03'), lent('e4', '2026-12-04')]

  it('keeps an older lent email while its record has more', () => {
    const response = { activities: firstPage, more_emails_from: [lead] }
    expect(isOlderLentEmail(lent('e1', '2026-12-01'), response)).toBe(true)
  })

  it('drops one the first page covers but no longer has, as after a delete', () => {
    const response = { activities: firstPage, more_emails_from: [lead] }
    expect(isOlderLentEmail(lent('gone', '2026-12-03 12:00'), response)).toBe(
      false,
    )
  })

  it('drops every missing one once its record has no more', () => {
    const response = { activities: firstPage, more_emails_from: [] }
    expect(isOlderLentEmail(lent('e1', '2026-12-01'), response)).toBe(false)
  })
})
