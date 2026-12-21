import { describe, expect, it } from 'vitest'
import {
  findPart,
  getPartGroups,
  isFormPart,
  isPanelPart,
  rowPartKey,
} from '@/components/CustomizeDialog/parts'

// get_layout_parts' tables of a deal
const table = (fieldname, doctype, placedIn, usedBy = []) => ({
  fieldname,
  label: fieldname[0].toUpperCase() + fieldname.slice(1),
  doctype,
  placed_in: placedIn,
  used_by: usedBy,
})
const products = table('products', 'CRM Products', ['Details'], ['CRM Lead'])
const contacts = table('contacts', 'CRM Contacts', [])
const responses = table('responses', 'CRM Rolling Response Time', [
  'Quick Entry',
])

const labels = (groups) =>
  groups.map((group) => [group.group, group.parts.map((part) => part.label)])

describe('Customize dialog part switcher', () => {
  it('groups a record page doctype’s parts: Record page, Forms, Table rows', () => {
    const groups = getPartGroups({
      doctype: 'CRM Organization',
      tables: [products, contacts, responses],
    })

    expect(labels(groups)).toEqual([
      ['Record page', ['Details', 'Side panel']],
      ['Forms', ['Quick entry', 'Required fields']],
      ['Table rows', ['Products', 'Responses']],
    ])
    expect(groups.flatMap((g) => g.parts).map((p) => p.type)).toEqual([
      'Details',
      'Side Panel',
      'Quick Entry',
      'Required Fields',
      'Grid Row',
      'Grid Row',
    ])
  })

  it('gives a lead and a deal an Inbox panel part, after the record page’s', () => {
    for (const doctype of ['CRM Lead', 'CRM Deal']) {
      const groups = getPartGroups({ doctype, tables: [products] })

      expect(labels(groups)).toEqual([
        ['Record page', ['Details', 'Side panel']],
        ['Inbox', ['Inbox panel']],
        ['Forms', ['Quick entry', 'Required fields']],
        ['Table rows', ['Products']],
      ])
      expect(findPart(groups, 'Inbox Panel')).toMatchObject({
        key: 'Inbox Panel',
        type: 'Inbox Panel',
        doctype,
        title: 'Inbox panel',
        icon: 'lucide-inbox',
      })
    }
  })

  it('gives a record that opens in a dialog no Inbox panel', () => {
    const groups = getPartGroups({ doctype: 'CRM Task', isDialogRecord: true })

    expect(findPart(groups, 'Inbox Panel')).toBeUndefined()
  })

  it('leaves out Table rows when no table is placed', () => {
    const groups = getPartGroups({ doctype: 'CRM Deal', tables: [contacts] })

    expect(groups.map((group) => group.group)).toEqual([
      'Record page',
      'Inbox',
      'Forms',
    ])
  })

  it('gives a record that opens in a dialog one Record dialog part, its Quick Entry layout', () => {
    const groups = getPartGroups({
      doctype: 'CRM Task',
      isDialogRecord: true,
      tables: [table('items', 'Task Item', ['Details'])],
    })

    expect(labels(groups)).toEqual([
      ['forms', ['Record dialog', 'Required fields']],
    ])
    expect(groups[0].hideLabel).toBe(true)
    expect(findPart(groups, 'Quick Entry').label).toBe('Record dialog')
    expect(findPart(groups, 'Details')).toBeUndefined()
  })

  it('a dialog record’s table gets a part only from its Quick Entry layout', () => {
    const groups = getPartGroups({
      doctype: 'CRM Call Log',
      isDialogRecord: true,
      tables: [table('links', 'Dynamic Link', ['Quick Entry'])],
    })

    expect(groups.at(-1).parts.map((part) => part.key)).toEqual([
      rowPartKey('Dynamic Link'),
    ])
  })
})

describe('Customize dialog table row parts', () => {
  it('keeps a row part per child doctype, for the record’s table', () => {
    const groups = getPartGroups({ doctype: 'CRM Deal', tables: [products] })
    const part = findPart(groups, rowPartKey('CRM Products'))

    expect(part).toMatchObject({
      type: 'Grid Row',
      doctype: 'CRM Products',
      parentDoctype: 'CRM Deal',
      fieldname: 'products',
      label: 'Products',
      title: 'Products · Row',
      usedBy: ['CRM Lead'],
    })
    expect(isFormPart(part)).toBe(true)
  })

  it('lists two tables of one child doctype once', () => {
    const groups = getPartGroups({
      doctype: 'CRM Deal',
      tables: [products, { ...products, fieldname: 'more_products' }],
    })

    expect(groups.at(-1).parts).toHaveLength(1)
  })

  it('keeps the part a gear opened, even for a table no form part places', () => {
    const groups = getPartGroups({
      doctype: 'CRM Deal',
      tables: [contacts],
      currentKey: rowPartKey('CRM Contacts'),
    })

    expect(groups.at(-1).parts.map((part) => part.label)).toEqual(['Contacts'])
  })

  it('the Side panel and the Inbox panel are the parts that are not forms', () => {
    const parts = getPartGroups({ doctype: 'CRM Deal' }).flatMap(
      (group) => group.parts,
    )

    expect(parts.filter((part) => !isFormPart(part)).map((p) => p.key)).toEqual(
      ['Side Panel', 'Inbox Panel'],
    )
    expect(parts.filter(isPanelPart).map((p) => p.key)).toEqual([
      'Side Panel',
      'Inbox Panel',
    ])
  })
})
