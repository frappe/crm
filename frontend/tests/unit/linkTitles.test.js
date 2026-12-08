import { describe, expect, it, vi } from 'vitest'

const { call } = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('frappe-ui', () => ({ createResource: vi.fn(), call }))

import {
  getLinkTitle,
  getRecordTitle,
  prefetchLinkTitles,
  setRecordTitles,
} from '@/data/linkTitles'

const flushPromises = () => new Promise((resolve) => setTimeout(resolve))

describe('getLinkTitle', () => {
  const titles = { 'CRM Lead::CRM-LEAD-2026-00112': 'Barry Miles' }

  it("shows a Link value's record title", () => {
    const field = { fieldtype: 'Link', fieldname: 'lead', options: 'CRM Lead' }
    expect(getLinkTitle(titles, field, { lead: 'CRM-LEAD-2026-00112' })).toBe(
      'Barry Miles',
    )
  })

  it('reads the doctype of a Dynamic Link from its options field', () => {
    const field = {
      fieldtype: 'Dynamic Link',
      fieldname: 'reference_name',
      options: 'reference_doctype',
    }
    const doc = {
      reference_doctype: 'CRM Lead',
      reference_name: 'CRM-LEAD-2026-00112',
    }
    expect(getLinkTitle(titles, field, doc)).toBe('Barry Miles')
  })

  it('falls back to the name when the doctype shows no titles', () => {
    const field = {
      fieldtype: 'Link',
      fieldname: 'territory',
      options: 'CRM Territory',
    }
    expect(getLinkTitle(titles, field, { territory: 'USA' })).toBe('USA')
    expect(getLinkTitle(undefined, field, { territory: 'USA' })).toBe('USA')
  })
})

describe('getRecordTitle', () => {
  it("fetches a record's title once and returns it when it arrives", async () => {
    call.mockResolvedValue('Jane Doe')

    expect(getRecordTitle('User', 'a1b2c3d4e5')).toBe('')
    await flushPromises()
    expect(getRecordTitle('User', 'a1b2c3d4e5')).toBe('Jane Doe')
    expect(call).toHaveBeenCalledTimes(1)
    expect(call).toHaveBeenCalledWith('frappe.desk.search.get_link_title', {
      doctype: 'User',
      docname: 'a1b2c3d4e5',
    })
  })

  it('gives no title for a value that is its own title or not a record', async () => {
    call.mockImplementation((_, { docname }) => Promise.resolve(docname))

    getRecordTitle('User', 'Jane Doe')
    await flushPromises()
    expect(getRecordTitle('User', 'Jane Doe')).toBe('')
  })
})

describe('prefetchLinkTitles', () => {
  it('fetches only values that name a record', () => {
    call.mockClear()
    call.mockResolvedValue('')
    const field = { fieldtype: 'Link', options: 'User' }

    prefetchLinkTitles([
      { field, operator: 'equals', value: 'prefetch-equals' },
      { field, operator: 'in', value: ['prefetch-in'] },
      { field, operator: 'like', value: '%prefetch-like%' },
      { field, operator: 'is', value: 'set' },
    ])

    const fetched = call.mock.calls.map(([, { docname }]) => docname)
    expect(fetched).toEqual(['prefetch-equals', 'prefetch-in'])
  })
})

describe('setRecordTitles', () => {
  it('gives known titles without a request', () => {
    call.mockClear()
    setRecordTitles('User', {
      p1q2r3s4t5: 'Mary Major',
      Administrator: 'Administrator',
    })

    expect(getRecordTitle('User', 'p1q2r3s4t5')).toBe('Mary Major')
    expect(getRecordTitle('User', 'Administrator')).toBe('')
    expect(call).not.toHaveBeenCalled()
  })
})
