import { describe, expect, it, vi } from 'vitest'

const cached = new Map()
vi.mock('frappe-ui', () => ({
  getCachedResource: (key) => cached.get(JSON.stringify(key)),
}))

const { getSkeletonShape, getUsualShape, shapeOf } = await import(
  '@/components/CustomizeDialog/skeletonShape'
)

const column = (...fields) => ({ fields })
const section = (columns, extra = {}) => ({ columns, ...extra })

describe('Customize dialog skeleton shape', () => {
  it('copies the columns and rows of a layout in tabs', () => {
    const tabs = [
      { sections: [section([column('a', 'b'), column('c')])] },
      { sections: [section([column('d')]), { name: 'contacts_section' }] },
    ]
    expect(shapeOf(tabs)).toEqual([[2, 1], [1]])
  })

  it('draws the side panel as one column and leaves out the sections the page hides', () => {
    const sections = [
      section([column('a', 'b', 'c')]),
      { name: 'contacts_section', contacts: [] },
      section([column('d')], { is_default: true }),
    ]
    expect(shapeOf(sections, true)).toEqual([[3]])
    expect(
      shapeOf([section([column('d')], { is_default: true })], true),
    ).toEqual([])
  })

  it('caps long layouts', () => {
    const long = Array.from({ length: 20 }, (_, i) => `f${i}`)
    const shape = shapeOf(
      Array.from({ length: 10 }, () => section([column(...long)])),
    )
    expect(shape).toHaveLength(8)
    expect(shape[0]).toEqual([12])
  })

  it('is null until the page has loaded the layout', () => {
    expect(shapeOf(undefined)).toBeNull()
  })

  it('uses the layout the page drew the part from', () => {
    cached.set(JSON.stringify(['Quick Entry', 'CRM Task']), {
      data: [
        {
          sections: [section([column('title'), column('status', 'priority')])],
        },
      ],
    })
    const part = { type: 'Quick Entry', doctype: 'CRM Task' }
    expect(getSkeletonShape(part, { isDialogRecord: true })).toEqual([[1, 2]])
  })

  it('falls back to each part’s usual shape', () => {
    const part = (type) => ({
      type,
      doctype: 'CRM Lead',
      parentDoctype: 'CRM Lead',
    })
    expect(getSkeletonShape(part('Side Panel'))).toEqual(
      getUsualShape('Side Panel'),
    )
    expect(
      getUsualShape('Side Panel').every((columns) => columns.length === 1),
    ).toBe(true)
    expect(getUsualShape('Required Fields')).toEqual([[2]])
    expect(getUsualShape('Grid Row')).toEqual([[3, 3]])
    expect(getUsualShape('Quick Entry', true)).toEqual([[3, 3]])
    expect(getUsualShape('Details')[0]).toHaveLength(3)
  })
})
