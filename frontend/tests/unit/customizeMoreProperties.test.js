import { describe, expect, it } from 'vitest'
import {
  getCustomizeFormUrl,
  getMoreRows,
  getOptionRows,
  getOptionsText,
} from '@/components/CustomizeDialog/moreProperties'

const MORE = [
  'placeholder',
  'fetch_from',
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
const labels = (one) => getMoreRows(one).map((row) => row.label)
const COMMON = [
  'Placeholder',
  'Fetch from',
  'Unique',
  'Set only once',
  'Copy value',
]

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
    ])
    const type = getMoreRows(currency)[0]
    expect(type.options.map((option) => option.value)).toEqual([
      'Currency',
      'Float',
      'Percent',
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
      ...COMMON,
    ])
    expect(labels(field('Select'))).toEqual(['Sort options', ...COMMON])
  })

  it('each type gets its own rows', () => {
    expect(labels(field('Data'))).toEqual(['Length', ...COMMON])
    expect(labels(field('Duration'))).toEqual([
      'Hide days',
      'Hide seconds',
      ...COMMON,
    ])
    expect(labels(field('Attach'))).toEqual(['Public by default', ...COMMON])
    expect(labels(field('Check'))).toEqual([
      'Fetch from',
      'Set only once',
      'Copy value',
    ])
    expect(labels(field('Text Editor'))).not.toContain('Unique')
  })

  it('leaves out what this Frappe does not have, and Type for a new field', () => {
    const older = field('Int')
    delete older.min_value
    delete older.max_value
    expect(labels(older)).not.toContain('Lowest value')
    expect(
      labels(
        field('Float', {
          is_new: true,
          allowed_fieldtypes: ['Float', 'Currency'],
        }),
      ),
    ).not.toContain('Type')
  })

  it('Copy value is no_copy off', () => {
    const row = getMoreRows(field('Data')).find((one) => one.key === 'no_copy')
    expect(row).toMatchObject({ label: 'Copy value', inverted: true })
  })

  it('keeps a blank first option apart from the rows', () => {
    expect(getOptionRows('\nGold\nSilver')).toEqual(['Gold', 'Silver'])
    expect(getOptionsText(['Gold', 'Bronze'], '\nGold\nSilver')).toBe(
      '\nGold\nBronze',
    )
    expect(getOptionsText(['Gold'], 'Gold\nSilver')).toBe('Gold')
  })

  it('All properties opens the desk’s Customize Form for the doctype', () => {
    expect(getCustomizeFormUrl('CRM Deal')).toBe(
      '/app/customize-form?doc_type=CRM%20Deal',
    )
  })
})
