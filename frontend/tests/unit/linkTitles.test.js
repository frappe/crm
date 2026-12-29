import { describe, expect, it, vi } from 'vitest'

vi.mock('frappe-ui', () => ({ createResource: vi.fn() }))

import { getLinkTitle } from '@/data/linkTitles'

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
