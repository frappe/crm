import { describe, expect, it } from 'vitest'
import {
  isFieldSection,
  mergePanelSections,
  splitStickySections,
  withNameFirst,
} from '@/utils/pageExtensions'

const people = { name: 'people', sticky: true, component: {} }
const sla = { name: 'sla', sticky: true, component: {} }
const connections = { name: 'connections', component: {} }
const details = { name: 'details', columns: [{ fields: [] }] }

describe('splitStickySections', () => {
  it('keeps the sticky sections at the top, each group in order', () => {
    const contacts = { name: 'contacts', sticky: true, component: {} }
    expect(
      splitStickySections([people, connections, contacts, sla, details]),
    ).toEqual({
      top: [people, contacts, sla],
      rest: [connections, details],
    })
  })

  it('has no top group when no section is sticky', () => {
    expect(splitStickySections([connections, details]).top).toEqual([])
  })
})

describe('mergePanelSections', () => {
  it("sets a built-in section's sticky and collapsed from a script item", () => {
    const merged = mergePanelSections(
      [people, details],
      [
        { name: 'people', sticky: false },
        { name: 'details', sticky: true, collapsed: true },
      ],
    )
    expect(merged).toEqual([
      { ...people, sticky: false },
      { ...details, sticky: true, opened: false },
    ])
  })
})

describe('withNameFirst', () => {
  it('puts People first until an order names it', () => {
    expect(withNameFirst(['sla', 'next_step'], 'people')).toEqual([
      'people',
      'sla',
      'next_step',
    ])
    const order = ['sla', 'people']
    expect(withNameFirst(order, 'people')).toBe(order)
  })
})

describe('isFieldSection', () => {
  it('is a Side Panel layout section, not a component one', () => {
    expect(isFieldSection(details)).toBe(true)
    expect(isFieldSection(connections)).toBe(false)
  })
})
