const {
  PAGE_FILTER_QUERY_KEYS,
  getPageFilterLabel,
  getPageQueryFilters,
  withoutPageFilterQuery,
} = await import('@/utils/pageFilter')
const { getQueryFilters } = await import('@/utils/genericListView')

const importQuery = {
  import: 'IMP-1',
  import_field: 'creation',
  import_user: 'ann@example.com',
  import_from: '2026-12-01 10:00:00',
  import_to: '2026-12-01 10:05:00',
}

describe('page filters', () => {
  it("read a Connections View all's linked records and name the record", () => {
    const query = { filters: '{"organization":"Acme"}', linked_to: 'Acme' }
    expect(getPageQueryFilters(query)).toEqual({ organization: 'Acme' })
    expect(getPageFilterLabel(query)).toBe('Linked to Acme')
  })

  it("take a list script's label for a link's filters, else Linked to", () => {
    const query = { filters: '{"status":"Pending"}', linked_to: 'Acme' }
    const labeler = (filters) =>
      filters.status ? `Only ${filters.status}` : ''
    expect(getPageFilterLabel(query, '', labeler)).toBe('Only Pending')
    const other = { filters: '{"owner":"a@b.com"}', linked_to: 'Acme' }
    expect(getPageFilterLabel(other, '', labeler)).toBe('Linked to Acme')
    // it names only a link's filters, not an import's records
    expect(getPageFilterLabel(importQuery, '', () => 'Mine')).toBe(
      'From import',
    )
  })

  it("read one import's records", () => {
    expect(getPageQueryFilters(importQuery)).toEqual({
      owner: 'ann@example.com',
      creation: ['between', ['2026-12-01 10:00:00', '2026-12-01 10:05:00']],
    })
    expect(getPageFilterLabel(importQuery)).toBe('From import')
  })

  it("name the Brief's records first", () => {
    expect(getPageFilterLabel(importQuery, "From today's brief")).toBe(
      "From today's brief",
    )
    expect(getPageFilterLabel({ status: 'Open' })).toBe('')
  })

  it("are never read as the user's filters, and clear apart from them", () => {
    const query = { ...importQuery, brief: 'L-1,L-2', status: 'Open' }
    expect(getQueryFilters(query, PAGE_FILTER_QUERY_KEYS)).toEqual({
      status: 'Open',
    })
    expect(withoutPageFilterQuery(query)).toEqual({ status: 'Open' })
  })
})
