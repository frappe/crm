import {
  getConnectionRows,
  getCreateOptions,
  getNewRecordValues,
  getPeekRecords,
  getViewAllQuery,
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
  it('draws only doctypes with linked records, newest first', () => {
    const groups = [
      {
        doctype: 'CRM Deal',
        records: [record('D-1', '2026-01-01'), record('D-2', '2026-02-01')],
      },
    ]
    const links = [
      { doctype: 'Contract', fieldname: 'party' },
      { doctype: 'CRM Deal', fieldname: 'organization' },
    ]
    const rows = getConnectionRows(groups, links)
    expect(rows.map((row) => row.doctype)).toEqual(['CRM Deal'])
    expect(rows[0].records.map((r) => r.reference_docname)).toEqual([
      'D-2',
      'D-1',
    ])
    expect(rows[0].link.fieldname).toBe('organization')
  })

  it('has no link for a doctype the user cannot create, or through a child table', () => {
    const groups = [{ doctype: 'CRM Deal', records: [record('D-1', '')] }]
    expect(getConnectionRows(groups, [])[0].link).toBe(null)
    const table = [
      {
        doctype: 'CRM Deal',
        fieldname: 'contact',
        table_fieldname: 'contacts',
      },
    ]
    expect(getConnectionRows(groups, table)[0].link).toBe(null)
  })
})

describe('getCreateOptions', () => {
  it('offers each doctype that can link here once, with its link', () => {
    const links = [
      { doctype: 'Contract', fieldname: 'party' },
      { doctype: 'Contract', fieldname: 'second_party' },
      { doctype: 'CRM Deal', fieldname: 'organization' },
    ]
    expect(getCreateOptions(links, getRoute)).toEqual([
      { doctype: 'Contract', link: links[0] },
      { doctype: 'CRM Deal', link: links[2] },
    ])
  })

  it('skips bookkeeping, hidden and closed doctypes and child table links', () => {
    const links = [
      { doctype: 'ToDo', fieldname: 'reference_name' },
      { doctype: 'Hidden', fieldname: 'party' },
      { doctype: 'CRM Deal', fieldname: 'organization' },
      { doctype: 'Address', fieldname: 'link_name', table_fieldname: 'links' },
    ]
    expect(getCreateOptions(links, getRoute, ['CRM Deal'])).toEqual([])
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
