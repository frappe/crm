// dataImport.ts formats its rows through the timeline settings, which load FCRM Settings
vi.mock('@/composables/useTimelinePreferences', () => ({
  timestampCell: () => ({}),
}))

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
