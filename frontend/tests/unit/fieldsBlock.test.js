import { applyFieldsBlock, getBlockOrder } from '@/utils/fieldsBlock'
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
