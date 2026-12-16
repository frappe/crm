import { toFormLayout } from '@/fieldKit/formLayout'
import { shownField } from '@/fieldKit/shownField'
import { fieldsToFill, isSectionShown } from '@/utils/fieldTransforms'

// a Sales Manager can save a section's condition, so a record page parses it and never runs it
const SCRIPTS = [
  'eval:(globalThis.__ran = true)',
  'eval:(window.__ran = true) || true',
  'eval:fetch("/x")',
  'eval:doc.constructor.constructor("globalThis.__ran = true")()',
  'eval:[globalThis.__ran = true].includes(1)',
]

describe('Record page: layout conditions are read, never run', () => {
  beforeEach(() => {
    globalThis.__ran = false
  })
  afterAll(() => {
    delete globalThis.__ran
  })

  for (const condition of SCRIPTS) {
    it(`never runs ${condition}`, () => {
      const field = {
        fieldname: 'website',
        fieldtype: 'Data',
        depends_on: condition,
        mandatory_depends_on: condition,
        read_only_depends_on: condition,
      }
      const tabs = [
        {
          name: 't',
          sections: [
            {
              name: 's',
              depends_on: condition,
              columns: [{ fields: [field] }],
            },
          ],
        },
      ]

      expect(isSectionShown({ depends_on: condition }, {})).toBe(true)
      const shown = shownField(field, { doc: {} })
      expect([shown.visible, shown.reqd, shown.read_only]).toEqual([
        true,
        false,
        false,
      ])
      expect(fieldsToFill(tabs, {})).toHaveLength(1)
      toFormLayout(tabs, { doc: {} })
      expect(globalThis.__ran).toBe(false)
    })
  }

  it('still hides and shows sections and fields by their conditions', () => {
    const lost = '["Lost", "Junk"].includes(doc.status)'
    const section = { depends_on: `eval:${lost}` }
    expect(isSectionShown(section, { status: 'Lost' })).toBe(true)
    expect(isSectionShown(section, { status: 'Won' })).toBe(false)
    expect(isSectionShown({ depends_on: 'website' }, { website: 'x' })).toBe(
      true,
    )
    expect(isSectionShown({ depends_on: 'website' }, {})).toBe(false)

    const field = {
      fieldname: 'lost_reason',
      fieldtype: 'Data',
      depends_on: `eval:${lost}`,
      mandatory_depends_on: 'eval:doc.status == "Lost"',
      read_only_depends_on: 'eval:doc.locked?.length > 0',
    }
    const lostDeal = shownField(field, {
      doc: { status: 'Lost', locked: 'y', lost_reason: 'Price' },
    })
    expect([lostDeal.visible, lostDeal.reqd, lostDeal.read_only]).toEqual([
      true,
      true,
      true,
    ])
    const wonDeal = shownField(field, { doc: { status: 'Won' } })
    expect([wonDeal.visible, wonDeal.reqd, wonDeal.read_only]).toEqual([
      false,
      false,
      false,
    ])
  })

  it("reads a grid row's section against the row, with the record as parent", () => {
    const section = { depends_on: 'eval:parent.status == "Won" && doc.qty > 1' }
    expect(isSectionShown(section, { qty: 2 }, { status: 'Won' })).toBe(true)
    expect(isSectionShown(section, { qty: 2 }, { status: 'Lost' })).toBe(false)
  })

  it('hands the kit decided fields and sections, with no condition left to run', () => {
    const field = {
      fieldname: 'website',
      fieldtype: 'Data',
      depends_on: 'eval:doc.status == "Won"',
      mandatory_depends_on: 'eval:doc.status == "Won"',
      read_only_depends_on: 'eval:doc.status == "Won"',
    }
    const tabs = [
      {
        name: 't',
        sections: [
          {
            name: 's',
            depends_on: 'eval:doc.status == "Won"',
            columns: [{ fields: [field] }],
          },
        ],
      },
    ]
    const [section] = toFormLayout(tabs, { doc: { status: 'Open' } })[0]
      .sections
    const [node] = section.columns[0].fields
    expect(section.hidden).toBe(true)
    expect(section.dependsOn).toBeUndefined()
    expect([
      node.dependsOn,
      node.mandatoryDependsOn,
      node.readOnlyDependsOn,
    ]).toEqual([undefined, undefined, undefined])
    expect(node.override.hidden).toBe(true)
  })
})
