import {
  ROW_LIMIT,
  getConnectionRows,
  getCountLabel,
  getNewRecordValues,
  getShownRows,
  getConnectedCount,
  getPeekRecords,
  getViewAllQuery,
  isConnectionsSectionShown,
  withExactCount,
} from '@/utils/connections'
import { getListQueryFilters } from '@/utils/genericListView'
import { describe, expect, it } from 'vitest'

const getRoute = (doctype) => (doctype === 'Hidden' ? null : `/${doctype}`)

const record = (name, modified, extra = {}) => ({
  reference_doctype: 'CRM Deal',
  reference_docname: name,
  title: name,
  modified,
  ...extra,
})

describe('getConnectionRows', () => {
  it('sorts each group newest first and adds muted rows after', () => {
    const groups = [
      {
        doctype: 'CRM Deal',
        records: [record('D-1', '2026-01-01'), record('D-2', '2026-02-01')],
      },
    ]
    const links = [
      { doctype: 'CRM Deal', fieldname: 'organization' },
      { doctype: 'Contract', fieldname: 'party' },
    ]
    const rows = getConnectionRows(groups, links, getRoute)
    expect(rows.map((row) => row.doctype)).toEqual(['CRM Deal', 'Contract'])
    expect(rows[0].records.map((r) => r.reference_docname)).toEqual([
      'D-2',
      'D-1',
    ])
    expect(rows[0].link.fieldname).toBe('organization')
    expect(rows[1].records).toEqual([])
  })

  it('has no link for a doctype the user cannot create', () => {
    const groups = [{ doctype: 'CRM Deal', records: [record('D-1', '')] }]
    expect(getConnectionRows(groups, [], getRoute)[0].link).toBe(null)
  })

  it('skips bookkeeping doctypes and doctypes that do not open in CRM', () => {
    const links = [
      { doctype: 'ToDo', fieldname: 'reference_name' },
      { doctype: 'Hidden', fieldname: 'party' },
    ]
    expect(getConnectionRows([], links, getRoute)).toEqual([])
  })

  it('creates only through a link outside a child table', () => {
    const links = [
      { doctype: 'Address', fieldname: 'link_name', table_fieldname: 'links' },
    ]
    const rows = getConnectionRows([], links, getRoute)
    expect(rows).toHaveLength(1)
    expect(rows[0].link).toBe(null)
  })
})

describe('Connections rows: order, hidden doctypes and the limit', () => {
  const groups = [
    { doctype: 'Quotation', records: [record('Q-1', '')] },
    { doctype: 'CRM Deal', records: [record('D-1', '')] },
  ]
  const links = [
    { doctype: 'Contract', fieldname: 'party' },
    { doctype: 'CRM Deal', fieldname: 'contact' },
    { doctype: 'Project', fieldname: 'customer' },
    { doctype: 'Quotation', fieldname: 'party_name' },
  ]

  it('puts doctypes with records first, then the empty ones, each in its order', () => {
    const rows = getConnectionRows(groups, links, getRoute)
    expect(rows.map((row) => row.doctype)).toEqual([
      'Quotation',
      'CRM Deal',
      'Contract',
      'Project',
    ])
  })

  it('leaves out an empty row of a doctype a linkedList tab lists', () => {
    const rows = getConnectionRows([groups[0]], links, getRoute, ['CRM Deal'])
    expect(rows.map((row) => row.doctype)).toEqual([
      'Quotation',
      'Contract',
      'Project',
    ])
  })

  it(`shows ${ROW_LIMIT} rows, and the rest with Show more`, () => {
    const rows = Array.from({ length: 8 }, (_, i) => ({ doctype: `D${i}` }))
    const collapsed = getShownRows(rows)
    expect(collapsed.rows.map((row) => row.doctype)).toEqual([
      'D0',
      'D1',
      'D2',
      'D3',
      'D4',
    ])
    expect(collapsed.hiddenCount).toBe(3)
    // Show less keeps the count, so the link can switch back
    expect(getShownRows(rows, true)).toEqual({ rows, hiddenCount: 3 })
  })

  it('has no Show more with 5 rows or fewer', () => {
    const rows = Array.from({ length: 5 }, (_, i) => ({ doctype: `D${i}` }))
    expect(getShownRows(rows)).toEqual({ rows, hiddenCount: 0 })
    expect(getShownRows([])).toEqual({ rows: [], hiddenCount: 0 })
  })
})

describe('count labels', () => {
  const group = (count, countCapped = false) => ({
    records: [record('D1', '2026')],
    count,
    countCapped,
  })

  it('shows the count, with a + when it stopped at its limit', () => {
    expect(getCountLabel(group(3))).toBe('3')
    expect(getCountLabel(group(1000, true))).toBe('1,000+')
  })

  it('counts the doctypes with records, not the records', () => {
    expect(getConnectedCount([group(1000, true)])).toBe(1)
    const empty = { records: [], count: 0 }
    expect(getConnectedCount([group(2), group(3), empty])).toBe(2)
  })

  it('takes the exact count once fetched', () => {
    const row = { doctype: 'CRM Lead', ...group(1000, true) }
    expect(withExactCount(row, {})).toBe(row)
    expect(withExactCount(row, { 'CRM Lead': 274176 })).toMatchObject({
      count: 274176,
      countCapped: false,
    })
  })
})

describe('isConnectionsSectionShown', () => {
  it('shows the section while the linked records load', () => {
    expect(isConnectionsSectionShown(null)).toBe(true)
  })

  it('hides it when no records link here', () => {
    expect(isConnectionsSectionShown([])).toBe(false)
  })

  it('shows it when records link here', () => {
    const groups = [{ doctype: 'CRM Deal', records: [record('D1', '2026')] }]
    expect(isConnectionsSectionShown(groups)).toBe(true)
  })
})

describe('getPeekRecords', () => {
  it('shows at most five records', () => {
    const records = [1, 2, 3, 4, 5, 6].map((i) => record(`D-${i}`, ''))
    expect(getPeekRecords(records, 'Acme')).toHaveLength(5)
  })

  it("shows a record's name when it has this record's title", () => {
    const records = [
      record('D-1', '', { title: 'Acme' }),
      record('D-2', '', { title: 'Renewal' }),
    ]
    expect(getPeekRecords(records, 'Acme').map((r) => r.label)).toEqual([
      'D-1',
      'Renewal',
    ])
  })
})

describe('getNewRecordValues', () => {
  it('fills the link, and the doctype of a Dynamic Link', () => {
    expect(
      getNewRecordValues(
        { fieldname: 'organization' },
        'CRM Organization',
        'Acme',
      ),
    ).toEqual({ organization: 'Acme' })
    expect(
      getNewRecordValues(
        { fieldname: 'reference_name', doctype_fieldname: 'reference_doctype' },
        'Vendor',
        'V-1',
      ),
    ).toEqual({ reference_name: 'V-1', reference_doctype: 'Vendor' })
  })
})

describe('getViewAllQuery', () => {
  const acme = { doctype: 'CRM Organization', name: 'Acme', title: 'Acme Corp' }

  it('filters by the link field when there is one', () => {
    const row = { link: { fieldname: 'organization' }, records: [] }
    expect(getViewAllQuery(row, acme)).toEqual({
      organization: 'Acme',
    })
  })

  it('else by the names of the linked records', () => {
    const row = { link: null, records: [record('D-1', ''), record('D-2', '')] }
    expect(getViewAllQuery(row, acme)).toEqual({
      name: JSON.stringify(['in', ['D-1', 'D-2']]),
    })
  })

  it('names the record by its name when it has no title', () => {
    const row = { link: { fieldname: 'organization' }, records: [] }
    const query = getViewAllQuery(row, { ...acme, title: '' }, true)
    expect(query.linked_to).toBe('Acme')
  })

  it('puts them in one filters key for a built-in list page', () => {
    const row = { link: { fieldname: 'organization' }, records: [] }
    const query = getViewAllQuery(row, acme, true)
    expect(query).toEqual({
      filters: JSON.stringify({ organization: 'Acme' }),
      linked_to: 'Acme Corp',
    })
    expect(getListQueryFilters(query)).toEqual({ organization: 'Acme' })
  })
})

describe('getListQueryFilters', () => {
  it('ignores a missing or broken filters key', () => {
    expect(getListQueryFilters({})).toEqual({})
    expect(getListQueryFilters({ filters: '{oops' })).toEqual({})
    expect(getListQueryFilters({ filters: '"text"' })).toEqual({})
  })
})
