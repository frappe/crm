import { describe, expect, it } from 'vitest'
import {
  getMoreRows,
  getOptionRows,
  getOptionsText,
} from '@/components/CustomizeDialog/moreProperties'
import {
  readLinkFilters,
  sayLinkFilters,
  writeLinkFilters,
} from '@/components/CustomizeDialog/linkFilters'

const MORE = [
  'placeholder',
  'fetch_from',
  'fetch_if_empty',
  'link_filters',
  'permlevel',
  'ignore_user_permissions',
  'ignore_versioning',
  'in_import_template',
  'translatable',
  'ignore_xss_filter',
  'mask',
  'button_color',
  'in_list_view',
  'in_standard_filter',
  'in_global_search',
  'allow_in_quick_entry',
  'allow_on_submit',
  'print_hide',
  'print_hide_if_no_value',
  'print_width',
  'unique',
  'set_only_once',
  'no_copy',
  'sort_options',
  'precision',
  'non_negative',
  'min_value',
  'max_value',
  'length',
  'hide_days',
  'hide_seconds',
  'make_attachment_public',
]
const field = (fieldtype, extra = {}) => ({
  fieldname: 'f',
  fieldtype,
  options: '',
  allowed_fieldtypes: [fieldtype],
  ...Object.fromEntries(MORE.map((key) => [key, ''])),
  ...extra,
})
// where the field shows in CRM: these rows have tests of their own below
const PLACES = [
  'List column',
  'Table column',
  'Quick filter',
  'In search',
  'In quick entry',
  'Import template',
  'Edit after submit',
  'Hide in print',
  'Hide if empty',
  'Print width',
]
const allLabels = (one, part) => getMoreRows(one, part).map((row) => row.label)
const labels = (one) =>
  allLabels(one).filter((label) => !PLACES.includes(label))
const places = (one, part) =>
  allLabels(one, part).filter((label) => PLACES.includes(label))
// Unique only where Frappe takes it: Data, Link, Read Only and Int
const COMMON = [
  'Placeholder',
  'Fetch from',
  'Set only once',
  'Copy value',
  'Track changes',
  'Permission level',
]
const UNIQUE_COMMON = [
  'Placeholder',
  'Fetch from',
  'Unique',
  ...COMMON.slice(2),
]
const MASK = 'Mask value'

describe('Customize dialog: More properties', () => {
  it('a number gets its type, precision and limits, then the common rows', () => {
    const currency = field('Currency', {
      allowed_fieldtypes: ['Currency', 'Float', 'Percent'],
    })
    expect(labels(currency)).toEqual([
      'Type',
      'Precision',
      'Never negative',
      'Lowest value',
      'Highest value',
      ...COMMON,
      MASK,
    ])
    const type = getMoreRows(currency)[0]
    expect(type.options.map((option) => option.value)).toEqual([
      'Currency',
      'Float',
      'Percent',
    ])
    // Type offers only what the kit draws in the part
    const kit = { fieldtypes: ['Currency', 'Float'] }
    expect(getMoreRows(currency, kit)[0].options.map((o) => o.value)).toEqual([
      'Currency',
      'Float',
    ])
    // an Int has no precision
    expect(labels(field('Int'))).not.toContain('Precision')
  })

  it('a custom Select edits its options; a standard one only sorts them', () => {
    const custom = field('Select', {
      is_custom_field: true,
      allowed_fieldtypes: ['Select', 'Data'],
    })
    expect(labels(custom)).toEqual([
      'Type',
      'Options',
      'Sort options',
      'Translatable',
      ...COMMON,
      MASK,
    ])
    expect(labels(field('Select'))).toEqual([
      'Sort options',
      'Translatable',
      ...COMMON,
      MASK,
    ])
    // a custom doctype's own field is the site's too: the API lets it be deleted
    expect(labels(field('Select', { can_delete: true }))).toContain('Options')
  })

  it('each type gets its own rows', () => {
    expect(labels(field('Data'))).toEqual([
      'Length',
      'Translatable',
      ...UNIQUE_COMMON,
      MASK,
    ])
    expect(labels(field('Duration'))).toEqual([
      'Hide days',
      'Hide seconds',
      ...COMMON,
      MASK,
    ])
    expect(labels(field('Attach'))).toEqual(['Public by default', ...COMMON])
    expect(labels(field('Check'))).toEqual([
      'Fetch from',
      'Set only once',
      'Copy value',
      'Track changes',
      'Permission level',
    ])
    expect(labels(field('Text Editor'))).not.toContain('Unique')
  })

  it('a Link filters its records and is restricted by user permissions', () => {
    const link = field('Link', { options: 'CRM Organization' })
    expect(labels(link)).toEqual([
      'Link filters',
      'Restrict by user',
      ...UNIQUE_COMMON,
      MASK,
    ])
    // a Link made here has no record type to filter until Save
    expect(labels(field('Link', { is_new: true }))).not.toContain(
      'Link filters',
    )
    expect(labels(field('Data'))).not.toContain('Restrict by user')
  })

  it('text types translate; long text keeps HTML, a Long Text never translates', () => {
    expect(labels(field('Text'))).toEqual([
      'Translatable',
      'Allow HTML',
      'Placeholder',
      'Fetch from',
      'Set only once',
      'Copy value',
      'Track changes',
      'Permission level',
    ])
    expect(labels(field('Long Text'))).toContain('Allow HTML')
    expect(labels(field('Long Text'))).not.toContain('Translatable')
    expect(labels(field('Data'))).not.toContain('Allow HTML')
    expect(labels(field('Int'))).not.toContain('Translatable')
  })

  it('Fetch if empty shows only with a Fetch from, right after it', () => {
    expect(labels(field('Data'))).not.toContain('Fetch if empty')
    const fetched = labels(
      field('Data', { fetch_from: 'organization.website' }),
    )
    expect(fetched.slice(fetched.indexOf('Fetch from'), -1)).toEqual([
      'Fetch from',
      'Fetch if empty',
      'Unique',
      'Set only once',
      'Copy value',
      'Track changes',
      'Permission level',
    ])
  })

  it('Permission level picks 0 to 9, a blank showing as 0', () => {
    const row = getMoreRows(field('Data')).find(
      (one) => one.key === 'permlevel',
    )
    expect(row).toMatchObject({ kind: 'select', emptyValue: '0' })
    expect(row.options.map((option) => option.value)).toEqual([
      '0',
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
    ])
  })

  it('leaves out what this Frappe does not have, and Type for a new field', () => {
    const older = field('Int')
    delete older.min_value
    delete older.max_value
    delete older.mask
    expect(labels(older)).not.toContain('Lowest value')
    expect(labels(older)).not.toContain(MASK)
    expect(
      labels(
        field('Float', {
          is_new: true,
          allowed_fieldtypes: ['Float', 'Currency'],
        }),
      ),
    ).not.toContain('Type')
  })

  it('Copy value, Track changes and Restrict by user are their ignore / no_ switch off', () => {
    const rows = getMoreRows(field('Data'))
    expect(rows.find((one) => one.key === 'no_copy')).toMatchObject({
      label: 'Copy value',
      inverted: true,
    })
    expect(rows.find((one) => one.key === 'ignore_versioning')).toMatchObject({
      label: 'Track changes',
      kind: 'switch',
      inverted: true,
    })
    const link = getMoreRows(field('Link', { options: 'CRM Organization' }))
    expect(
      link.find((one) => one.key === 'ignore_user_permissions'),
    ).toMatchObject({ label: 'Restrict by user', inverted: true })
  })

  it('keeps a blank first option apart from the rows', () => {
    expect(getOptionRows('\nGold\nSilver')).toEqual(['Gold', 'Silver'])
    expect(getOptionsText(['Gold', 'Bronze'], '\nGold\nSilver')).toBe(
      '\nGold\nBronze',
    )
    expect(getOptionsText(['Gold'], 'Gold\nSilver')).toBe('Gold')
  })
})

const ORG_FIELDS = {
  status: {
    fieldname: 'status',
    fieldtype: 'Select',
    label: 'Status',
    options: '\nActive\nClosed',
  },
  industry: {
    fieldname: 'industry',
    fieldtype: 'Link',
    label: 'Industry',
    options: 'CRM Industry',
  },
  is_partner: { fieldname: 'is_partner', fieldtype: 'Check', label: 'Partner' },
  employees: { fieldname: 'employees', fieldtype: 'Int', label: 'Employees' },
  website: { fieldname: 'website', fieldtype: 'Data', label: 'Website' },
}

describe('Customize dialog: Link filters', () => {
  it('rows go out as Frappe JSON on the linked doctype and read back the same', () => {
    const rows = [
      { fieldname: 'status', operator: 'eq', value: 'Active' },
      { fieldname: 'industry', operator: 'in', value: ['Banking', 'Retail'] },
      { fieldname: 'is_partner', operator: 'on', value: '' },
      { fieldname: 'employees', operator: 'gte', value: 10 },
      { fieldname: 'website', operator: 'set', value: '' },
    ]
    const stored = writeLinkFilters(rows, 'CRM Organization')
    expect(JSON.parse(stored)).toEqual([
      ['CRM Organization', 'status', '=', 'Active'],
      ['CRM Organization', 'industry', 'in', ['Banking', 'Retail']],
      ['CRM Organization', 'is_partner', '=', 1],
      ['CRM Organization', 'employees', '>=', 10],
      ['CRM Organization', 'website', 'is', 'set'],
    ])
    expect(readLinkFilters(stored, ORG_FIELDS)).toEqual({ join: 'and', rows })
  })

  it('no rows is no filters, and no filters is no rows', () => {
    expect(writeLinkFilters([], 'CRM Organization')).toBe('')
    expect(readLinkFilters('', ORG_FIELDS)).toEqual({ join: 'and', rows: [] })
    expect(sayLinkFilters('', ORG_FIELDS)).toEqual({ kind: 'empty', text: '' })
  })

  it('reads what desk writes: a list, "not set", 0 / 1 as text, "in" as text', () => {
    const stored = [
      ['CRM Organization', 'website', 'is', 'not set'],
      ['CRM Organization', 'is_partner', '=', '0'],
      ['CRM Organization', 'industry', 'not in', 'Banking, Retail'],
    ]
    expect(readLinkFilters(stored, ORG_FIELDS).rows).toEqual([
      { fieldname: 'website', operator: 'empty', value: '' },
      { fieldname: 'is_partner', operator: 'off', value: '' },
      { fieldname: 'industry', operator: 'nin', value: ['Banking', 'Retail'] },
    ])
  })

  it('says the filters in words, joined by and', () => {
    const stored = writeLinkFilters(
      [
        { fieldname: 'status', operator: 'eq', value: 'Active' },
        { fieldname: 'is_partner', operator: 'on', value: '' },
      ],
      'CRM Organization',
    )
    expect(sayLinkFilters(stored, ORG_FIELDS)).toEqual({
      kind: 'rules',
      text: 'Status is Active and Partner is on',
    })
  })

  it('filters the rows cannot show are kept, never rewritten', () => {
    for (const stored of [
      '[["CRM Organization", "owner", "=", "eval:frappe.session.user"]]',
      '[["CRM Organization", "website", "like", "%acme%"]]',
      '[["CRM Organization", "missing", "=", "x"]]',
      '[["CRM Organization", "status", "=", "eval:doc.status"]]',
      '{"status": "Active"}',
      'not json',
    ])
      expect(readLinkFilters(stored, ORG_FIELDS)).toBeNull()
    expect(sayLinkFilters('not json', ORG_FIELDS).kind).toBe('code')
  })
})

describe('Customize dialog: where a field shows', () => {
  const FORM = { isRow: false, isSubmittable: false }
  const ROW = { isRow: true, isSubmittable: false }

  it('a form part offers list, search, quick entry and print', () => {
    expect(places(field('Data'), FORM)).toEqual([
      'List column',
      'Quick filter',
      'In search',
      'In quick entry',
      'Import template',
      'Hide in print',
    ])
    // only the types Frappe searches; empty numbers can be left out of print
    expect(places(field('Int'), FORM)).toEqual([
      'List column',
      'Quick filter',
      'In quick entry',
      'Import template',
      'Hide in print',
      'Hide if empty',
    ])
    expect(places(field('Int', { print_hide: 1 }), FORM)).not.toContain(
      'Hide if empty',
    )
    // a button shows no value: no list column or quick filter
    expect(places(field('Button'), FORM)).toEqual([
      'In quick entry',
      'Import template',
      'Hide in print',
    ])
  })

  it('a row part offers its table column and print width', () => {
    expect(places(field('Data'), ROW)).toEqual([
      'Table column',
      'Import template',
      'Hide in print',
      'Print width',
    ])
    const column = getMoreRows(field('Data'), ROW).find(
      (row) => row.key === 'in_list_view',
    )
    expect(column.tooltip).toBe('A default column of this table')
  })

  it('Edit after submit only on a submittable record', () => {
    expect(places(field('Data'), FORM)).not.toContain('Edit after submit')
    expect(
      places(field('Data'), { isRow: false, isSubmittable: true }),
    ).toContain('Edit after submit')
    expect(
      places(field('Data'), { isRow: true, isSubmittable: true }),
    ).toContain('Edit after submit')
  })

  it('a Button’s color and a Read Only’s Fetch from are their type settings, not More rows', () => {
    expect(allLabels(field('Button'), FORM)).not.toContain('Color')
    expect(labels(field('Read Only'))).not.toContain('Fetch from')
    expect(labels(field('Data'))).toContain('Fetch from')
  })

  it('offers Unique only on the types Frappe takes it for', () => {
    for (const fieldtype of ['Data', 'Link', 'Read Only', 'Int'])
      expect(labels(field(fieldtype))).toContain('Unique')
    for (const fieldtype of ['Float', 'Currency', 'Select', 'Date', 'Text'])
      expect(labels(field(fieldtype))).not.toContain('Unique')
  })

  it('Precision offers Site default and 1 to 6, as Frappe checks it', () => {
    const row = getMoreRows(field('Float')).find(
      (one) => one.key === 'precision',
    )
    expect(row.options.map((option) => option.value)).toEqual([
      '',
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
    ])
  })

  it('every place row says where it acts', () => {
    for (const part of [FORM, ROW])
      for (const row of getMoreRows(field('Int'), part))
        if (PLACES.includes(row.label)) expect(row.tooltip).toBeTruthy()
  })
})
