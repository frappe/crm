import {
  applyFieldsBlock,
  applyScriptToFieldSections,
  getBlockOrder,
} from '@/utils/fieldsBlock'
import { mergePanelSections, orderByName } from '@/utils/pageExtensions'

const FIELDS = ['details', 'organization', 'contacts_section']

describe('getBlockOrder', () => {
  it('puts the block where the order names it, in layout order', () => {
    expect(getBlockOrder(['people', 'fields', 'sla'], FIELDS)).toEqual([
      'people',
      'details',
      'organization',
      'contacts_section',
      'sla',
    ])
  })

  it('takes the place of the first field section an old order names', () => {
    expect(
      getBlockOrder(['organization', 'people', 'details', 'sla'], FIELDS),
    ).toEqual(['details', 'organization', 'contacts_section', 'people', 'sla'])
  })

  it('leaves an order that names no field section as it is', () => {
    expect(getBlockOrder(['sla', 'people'], FIELDS)).toEqual(['sla', 'people'])
  })
})

describe('applyFieldsBlock', () => {
  it('hides and keeps at top every field section by the block', () => {
    const { items } = applyFieldsBlock(
      [{ name: 'fields', condition: false, sticky: true }],
      [],
      FIELDS,
    )
    expect(items).toEqual(
      FIELDS.map((name) => ({ name, condition: false, sticky: true })),
    )
  })

  it('leaves out a single field section hide or keep at top', () => {
    const { items } = applyFieldsBlock(
      [
        { name: 'organization', condition: false, sticky: true },
        { name: 'details', collapsed: true, condition: false },
        { name: 'people', sticky: false },
      ],
      [],
      FIELDS,
    )
    expect(items).toEqual([
      { name: 'details', collapsed: true },
      { name: 'people', sticky: false },
    ])
  })

  it("keeps a field section's own shown, as CRM's files set it per record", () => {
    const { items } = applyFieldsBlock(
      [{ name: 'details', shown: false, condition: true }],
      [],
      FIELDS,
    )
    expect(items).toEqual([{ name: 'details', shown: false }])
  })

  it('keeps a condition in code and a section a script draws', () => {
    const when = () => true
    const Panel = { name: 'Panel' }
    const { items } = applyFieldsBlock(
      [
        { name: 'details', condition: when },
        { name: 'organization', component: Panel, condition: false },
      ],
      [],
      FIELDS,
    )
    expect(items).toEqual([
      { name: 'details', condition: when },
      { name: 'organization', component: Panel, condition: false },
    ])
  })

  it('drops the block item when the panel has no field section', () => {
    const { items, order } = applyFieldsBlock(
      [
        { name: 'fields', condition: false },
        { name: 'sla', sticky: false },
      ],
      ['fields', 'sla'],
      [],
    )
    expect(items).toEqual([{ name: 'sla', sticky: false }])
    expect(order).toEqual(['fields', 'sla'])
  })

  it('draws an old personal layout as one block on the panel', () => {
    const sections = [
      { name: 'people', sticky: true },
      { name: 'details', columns: [] },
      { name: 'organization', columns: [] },
      { name: 'contacts_section', columns: [] },
      { name: 'connections' },
    ]
    const { items, order } = applyFieldsBlock(
      [{ name: 'organization', condition: false }],
      ['connections', 'contacts_section', 'people'],
      FIELDS,
    )
    const merged = orderByName(
      mergePanelSections(sections, items, { withHidden: true }),
      order,
    )
    expect(merged.map((section) => section.name)).toEqual([
      'connections',
      'details',
      'organization',
      'contacts_section',
      'people',
    ])
    expect(merged.every((section) => section.isShown !== false)).toBe(true)
  })
})

describe('applyScriptToFieldSections', () => {
  const layout = () => [
    { name: 'details', columns: [] },
    { name: 'lost_reason_section', columns: [] },
    { name: 'organization', columns: [], opened: true },
  ]
  const names = (sections) => sections.map((section) => section.name)

  it("drops a section whose `shown` is false, as record.js's Lost Reason", () => {
    const sections = applyScriptToFieldSections(layout(), [
      { name: 'lost_reason_section', shown: false },
    ])
    expect(names(sections)).toEqual(['details', 'organization'])
  })

  it('keeps it once `shown` is true', () => {
    const sections = applyScriptToFieldSections(layout(), [
      { name: 'lost_reason_section', shown: true },
    ])
    expect(names(sections)).toEqual(layout().map((section) => section.name))
  })

  it("leaves out the record page's Fields block", () => {
    const sections = applyScriptToFieldSections(layout(), [
      { name: 'fields', condition: false, sticky: true },
    ])
    expect(sections).toEqual(layout())
  })

  it("ignores a single section's own hide, as the record page does", () => {
    const sections = applyScriptToFieldSections(layout(), [
      { name: 'details', condition: false },
    ])
    expect(names(sections)).toEqual(names(layout()))
  })

  it('hides a section by a condition that is not met', () => {
    const sections = applyScriptToFieldSections(layout(), [
      { name: 'details', condition: () => false },
    ])
    expect(names(sections)).toEqual(['lost_reason_section', 'organization'])
  })

  it('collapses a section a script collapses', () => {
    const [, , organization] = applyScriptToFieldSections(layout(), [
      { name: 'organization', collapsed: true },
    ])
    expect(organization.opened).toBe(false)
  })

  it("leaves out the scripts' other sections and draws the layout's in place of theirs", () => {
    const Panel = { name: 'Panel' }
    const sections = applyScriptToFieldSections(layout(), [
      { name: 'next_step', component: Panel },
      { name: 'organization', component: Panel },
      { name: 'details', linkedList: { doctype: 'CRM Task', fieldname: 'x' } },
      { name: 'connections', condition: false },
    ])
    expect(sections).toEqual(layout())
  })

  it('hides a section whose own-drawing item hides it', () => {
    const Panel = { name: 'Panel' }
    const sections = applyScriptToFieldSections(layout(), [
      { name: 'organization', component: Panel, condition: () => false },
    ])
    expect(names(sections)).toEqual(['details', 'lost_reason_section'])
  })

  it('leaves the sections as they are with no script items', () => {
    expect(applyScriptToFieldSections(layout(), undefined)).toEqual(layout())
  })
})
