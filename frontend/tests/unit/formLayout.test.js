import { describe, expect, it } from 'vitest'
import {
  addSection,
  fieldsFromSections,
  findField,
  getKeys,
  makeMarker,
  moveField,
  moveSection,
  removeSection,
  sectionsFromFields,
  setColumns,
} from '@/components/FormEditor/formLayout'

const field = (fieldname) => ({ fieldname, fieldtype: 'Data' })
const keys = (sections) =>
  sections.map((section) => section.columns.map((column) => column.keys))

// one untitled section, then "Company" in two columns
const FIELDS = [
  field('first_name'),
  field('email'),
  {
    fieldname: 'section_break_s1',
    fieldtype: 'Section Break',
    label: 'Company',
  },
  field('organization'),
  { fieldname: 'column_break_c1', fieldtype: 'Column Break' },
  field('website'),
]

describe('form layout', () => {
  it('reads fields before the first Section Break into an untitled section', () => {
    const sections = sectionsFromFields(FIELDS)
    expect(keys(sections)).toEqual([
      [['first_name', 'email']],
      [['organization'], ['website']],
    ])
    expect(sections[0]).toMatchObject({ label: '', marker: null })
    expect(sections[1].label).toBe('Company')
    expect(sectionsFromFields([])).toHaveLength(1)
  })

  it('writes the same rows back, break fieldnames included', () => {
    const sections = sectionsFromFields(FIELDS)
    const rows = fieldsFromSections(sections, field)
    expect(rows.map((row) => row.fieldname)).toEqual(
      FIELDS.map((row) => row.fieldname),
    )
  })

  it('gives a new section and column a marker that is no field name', () => {
    expect(makeMarker('Section Break').fieldname).toMatch(/^section_break_\w+$/)
    expect(makeMarker('Column Break').fieldname).toMatch(/^column_break_\w+$/)
    const sections = sectionsFromFields(FIELDS)
    setColumns(sections[0], 2)
    const rows = fieldsFromSections(sections, field)
    expect(rows[2]).toMatchObject({ fieldtype: 'Column Break' })
    expect(rows[2].fieldname).toMatch(/^column_break_/)
  })

  it('moves a field within a column, across columns and across sections', () => {
    const sections = sectionsFromFields(FIELDS)
    moveField(sections, 'email', { section: 0, column: 0, index: 0 })
    expect(keys(sections)[0]).toEqual([['email', 'first_name']])

    moveField(sections, 'website', { section: 1, column: 0, index: 0 })
    expect(keys(sections)[1]).toEqual([['website', 'organization'], []])

    moveField(sections, 'first_name', { section: 1, column: 1 })
    expect(keys(sections)).toEqual([
      [['email']],
      [['website', 'organization'], ['first_name']],
    ])
    expect(findField(sections, 'first_name')).toEqual({
      section: 1,
      column: 1,
      index: 0,
    })
  })

  it('moves the dropped columns’ fields to the last kept column', () => {
    const sections = sectionsFromFields(FIELDS)
    setColumns(sections[1], 1)
    expect(keys(sections)[1]).toEqual([['organization', 'website']])
  })

  it('adds, moves and removes sections without losing fields', () => {
    const sections = sectionsFromFields(FIELDS)
    const added = addSection(sections, 1)
    expect(added.marker.fieldtype).toBe('Section Break')
    moveField(sections, 'email', { section: 1 })
    moveSection(sections, 1, 1)
    expect(sections[2]).toBe(added)

    removeSection(sections, 2)
    expect(keys(sections)[1]).toEqual([['organization'], ['website', 'email']])

    removeSection(sections, 0)
    expect(keys(sections)).toEqual([
      [
        ['first_name', 'organization'],
        ['website', 'email'],
      ],
    ])
    removeSection(sections, 0)
    expect(sections).toHaveLength(1)
    expect(getKeys(sections)).toHaveLength(4)
  })
})
