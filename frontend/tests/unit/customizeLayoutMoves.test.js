import { describe, expect, it } from 'vitest'
import {
  addColumn,
  addField,
  addSection,
  appendField,
  canStepField,
  moveColumn,
  removeColumn,
  removeSection,
  setColumnCount,
  stepField,
} from '@/components/CustomizeDialog/layoutMoves'

function section(name, ...columns) {
  return {
    name,
    label: name,
    tab: 'tab',
    collapsed: false,
    columns: columns.map((fields, index) => ({
      name: `${name}_${index}`,
      label: '',
      fields: [...fields],
    })),
  }
}
const fieldsOf = (sections) =>
  sections.map((s) => s.columns.map((column) => column.fields))

describe('stepField', () => {
  it('moves within a column, then on into the next section', () => {
    const sections = [
      section('deal', ['status', 'owner'], ['value']),
      section('org', ['organization'], ['website']),
    ]
    stepField(sections, 'status', 'down')
    expect(fieldsOf(sections)[0]).toEqual([['owner', 'status'], ['value']])

    // down at the bottom of a column: the top of the same column below
    stepField(sections, 'value', 'down')
    expect(fieldsOf(sections)).toEqual([
      [['owner', 'status'], []],
      [['organization'], ['value', 'website']],
    ])

    // up at the top of a column: the bottom of the same column above
    stepField(sections, 'organization', 'up')
    expect(fieldsOf(sections)[0]).toEqual([
      ['owner', 'status', 'organization'],
      [],
    ])
  })

  it('lands in the last column of a section with fewer columns', () => {
    const sections = [
      section('panel', ['status']),
      section('deal', ['owner'], ['value'], ['probability']),
    ]
    stepField(sections, 'probability', 'up')
    expect(fieldsOf(sections)[0]).toEqual([['status', 'probability']])
  })

  it('moves to the column before or after, keeping the row where it can', () => {
    const sections = [section('deal', ['status', 'owner'], ['value'])]
    stepField(sections, 'owner', 'right')
    expect(fieldsOf(sections)[0]).toEqual([['status'], ['value', 'owner']])
    stepField(sections, 'value', 'left')
    expect(fieldsOf(sections)[0]).toEqual([['value', 'status'], ['owner']])
  })

  it('stops at the edges', () => {
    const sections = [section('deal', ['status'], ['value'])]
    expect(canStepField(sections, 'status', 'up')).toBe(false)
    expect(canStepField(sections, 'status', 'down')).toBe(false)
    expect(canStepField(sections, 'status', 'left')).toBe(false)
    expect(canStepField(sections, 'value', 'right')).toBe(false)
    expect(canStepField(sections, 'status', 'right')).toBe(true)
    stepField(sections, 'status', 'up')
    expect(fieldsOf(sections)[0]).toEqual([['status'], ['value']])
  })
})

describe('columns', () => {
  it('deals the fields out again and drops the labels when the count changes', () => {
    const deal = section('deal', ['a', 'b', 'c'], ['d'])
    deal.columns[0].label = 'Stage'
    setColumnCount(deal, 3)
    expect(deal.columns.map((column) => column.fields)).toEqual([
      ['a', 'd'],
      ['b'],
      ['c'],
    ])
    expect(deal.columns.every((column) => column.label === '')).toBe(true)
    expect(deal.columns[0].name).toBe('deal_0')
  })

  it('adds a column up to three', () => {
    const deal = section('deal', ['a'], ['b'])
    expect(addColumn(deal)).toBe(true)
    expect(addColumn(deal)).toBe(false)
    expect(deal.columns).toHaveLength(3)
  })

  it('moves a column with its fields and label', () => {
    const deal = section('deal', ['a'], ['b'], ['c'])
    deal.columns[0].label = 'Left'
    expect(moveColumn(deal, 0, 1)).toBe(1)
    expect(deal.columns[1]).toMatchObject({ label: 'Left', fields: ['a'] })
    expect(moveColumn(deal, 2, 1)).toBe(2)
  })

  it('sends a removed column’s fields to the column before, or the next for the first', () => {
    const deal = section('deal', ['a'], ['b'], ['c'])
    removeColumn(deal, 2)
    expect(deal.columns.map((column) => column.fields)).toEqual([
      ['a'],
      ['b', 'c'],
    ])
    removeColumn(deal, 0)
    expect(deal.columns.map((column) => column.fields)).toEqual([
      ['b', 'c', 'a'],
    ])
    expect(removeColumn(deal, 0)).toBe(false)
  })
})

describe('sections', () => {
  it('adds a field to the shortest column of the first section', () => {
    const sections = [section('deal', ['a', 'b'], ['c'])]
    addField(sections, 'd')
    expect(fieldsOf(sections)[0]).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ])
  })

  it("lands a clicked field at the end of the section's last column", () => {
    const sections = [
      section('deal', ['a'], ['b', 'c']),
      section('org', ['d'], []),
    ]
    appendField(sections, 'e', 1)
    appendField(sections, 'f')
    expect(fieldsOf(sections)).toEqual([
      [['a'], ['b', 'c', 'f']],
      [['d'], ['e']],
    ])
  })

  it('lands a clicked field in the first column while every column is empty', () => {
    const sections = [section('deal', [], [], []), section('org', [], ['a'])]
    appendField(sections, 'b')
    appendField(sections, 'c', 1)
    expect(fieldsOf(sections)).toEqual([
      [['b'], [], []],
      [[], ['a', 'c']],
    ])
  })

  it('adds a section on the tab of the one before it', () => {
    const sections = [section('deal', ['a'])]
    sections[0].tab = 'overview'
    const index = addSection(sections, 0, { label: 'New section', columns: 2 })
    expect(index).toBe(1)
    expect(sections[1]).toMatchObject({ label: 'New section', tab: 'overview' })
    expect(sections[1].columns).toHaveLength(2)
  })

  it('adds a section on the tab it is given', () => {
    const sections = [section('deal', ['a'])]
    const index = addSection(sections, 0, { label: '', tab: 'more' })
    expect(sections[index].tab).toBe('more')
  })

  it('gives back a removed section’s fields', () => {
    const sections = [section('deal', ['a']), section('org', ['b'], ['c'])]
    expect(removeSection(sections, 1)).toEqual(['b', 'c'])
    expect(sections.map((s) => s.name)).toEqual(['deal'])
  })
})
