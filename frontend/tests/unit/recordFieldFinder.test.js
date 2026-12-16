import { describe, expect, it } from 'vitest'
import { getFinderGroups } from '@/components/GenericRecord/fieldFinder/finderItems'
import { registerLanding, landOn } from '@/fieldKit/landing'
import { SHORTCUTS, matchesShortcut } from '@/utils/shortcuts'
import { getPanelQuickActions } from '@/utils/recordPage'
import { shortcutRows } from '@/components/CommandPalette/shortcutsList'

const field = (fieldname, label, more = {}) => ({
  fieldname,
  label,
  fieldtype: 'Data',
  ...more,
})

const panelSections = [
  { name: 'people', label: '', component: {} },
  {
    name: 'person_section',
    label: 'Person',
    columns: [
      {
        fields: [
          field('email', 'Email'),
          field('mobile_no', 'Mobile No'),
          field('secret', 'Secret', { hidden: 1 }),
        ],
      },
    ],
  },
  {
    name: 'lost_section',
    label: 'Lost',
    depends_on: 'eval:doc.status == "Lost"',
    columns: [{ fields: [field('lost_reason', 'Lost Reason')] }],
  },
]

const detailsTabs = [
  {
    name: 'details_tab',
    label: 'Details',
    sections: [
      {
        name: 'lead_section',
        label: 'Lead',
        columns: [
          { fields: [field('email', 'Email'), field('source', 'Source')] },
          {
            fields: [
              field('break', 'Break', { fieldtype: 'Column Break' }),
              field('products', 'Products', { fieldtype: 'Table' }),
              field('created', 'Created', { read_only: 1 }),
              field('alt_mobile', 'Alternate mobile', {
                depends_on: 'eval:doc.source == "Phone"',
              }),
            ],
          },
        ],
      },
      {
        name: 'more_section',
        label: 'New Section',
        hideLabel: true,
        columns: [{ fields: [field('notes', 'Notes')] }],
      },
    ],
  },
]

const groups = (query = '', more = {}) =>
  getFinderGroups(query, {
    panelSections,
    detailsTabs,
    doc: { status: 'Open', source: 'Web', created: '2026-12-15' },
    ...more,
  })
const labels = (group) => group.items.map((item) => item.label)

describe('the record field finder', () => {
  it('lists the side panel first, then Details', () => {
    const [panel, details] = groups()
    expect(panel.label).toBe('Side panel')
    expect(labels(panel)).toEqual(['Email', 'Mobile No'])
    expect(details.label).toBe('Details')
    expect(labels(details)).toEqual(['Source', 'Products', 'Created', 'Notes'])
  })

  it('lists a field in both places once, under Side panel', () => {
    const [panel, details] = groups('email')
    expect(panel.items).toHaveLength(1)
    expect(panel.items[0]).toMatchObject({ place: 'panel', suffix: 'Person' })
    expect(details.items).toEqual([])
  })

  it('leaves out hidden fields, breaks and fields their conditions hide', () => {
    const all = groups().flatMap(labels)
    expect(all).not.toContain('Secret')
    expect(all).not.toContain('Break')
    expect(all).not.toContain('Lost Reason')
    expect(all).not.toContain('Alternate mobile')
    const shown = getFinderGroups('', {
      panelSections,
      detailsTabs,
      doc: { status: 'Lost', source: 'Phone' },
    }).flatMap(labels)
    expect(shown).toContain('Lost Reason')
    expect(shown).toContain('Alternate mobile')
  })

  it("follows a script's hidden over a section's condition and a tab", () => {
    const overrides = {
      lost_section: { hidden: false },
      person_section: { hidden: true },
      details_tab: { hidden: true },
    }
    const [panel, details] = groups('', { overrides })
    expect(labels(panel)).toEqual(['Lost Reason'])
    expect(details.items).toEqual([])
  })

  it('hides a field a script hides, and has no Details without the tab', () => {
    const [panel, details] = groups('', {
      overrides: { mobile_no: { hidden: true } },
      detailsTabs: null,
    })
    expect(labels(panel)).toEqual(['Email'])
    expect(details.items).toEqual([])
  })

  it('matches by label and shows the first five of a group', () => {
    expect(groups('MOB').flatMap(labels)).toEqual(['Mobile No'])
    const many = Array.from({ length: 8 }, (_, index) =>
      field(`f${index}`, `Field ${index}`),
    )
    const [panel] = getFinderGroups('field', {
      panelSections: [{ name: 's', label: 'S', columns: [{ fields: many }] }],
    })
    expect(panel.items).toHaveLength(5)
  })

  it('gives no cursor to a read-only field or a table', () => {
    const items = Object.fromEntries(
      groups()
        .flatMap((group) => group.items)
        .map((item) => [item.fieldname, item.takesCursor]),
    )
    expect(items).toMatchObject({
      source: true,
      created: false,
      products: false,
    })
    const [, details] = groups('source', {
      lockedFields: new Set(['source']),
    })
    expect(details.items[0].takesCursor).toBe(false)
  })

  it("names a section the form shows, never a hidden section's label", () => {
    const [, details] = groups()
    const notes = details.items.find((item) => item.fieldname === 'notes')
    expect(notes.suffix).toBe('')
    expect(details.items[0].suffix).toBe('Lead')
  })
})

describe('landing by place', () => {
  it('lands only on the surfaces of the place asked for', async () => {
    const record = {}
    const landed = []
    registerLanding(record, async (fieldname) =>
      landed.push(['form', fieldname]),
    )
    const stop = registerLanding(
      record,
      async (fieldname, { cursor }) =>
        landed.push(['panel', fieldname, cursor]),
      'panel',
    )
    await landOn(record, 'email')
    await landOn(record, 'email', { place: 'panel', cursor: false })
    expect(landed).toEqual([
      ['form', 'email'],
      ['panel', 'email', false],
    ])
    stop()
    expect(await landOn(record, 'email', { place: 'panel' })).toBe(false)
  })
})

describe('the Find a field key and quick action', () => {
  const key = (event) => ({ key: 'j', ...event })

  it('is ⌘J or Ctrl+J, with no Shift or Alt', () => {
    expect(matchesShortcut(key({ metaKey: true }), SHORTCUTS.findField)).toBe(
      true,
    )
    expect(matchesShortcut(key({ ctrlKey: true }), SHORTCUTS.findField)).toBe(
      true,
    )
    expect(matchesShortcut(key({}), SHORTCUTS.findField)).toBe(false)
    expect(
      matchesShortcut(
        key({ ctrlKey: true, shiftKey: true }),
        SHORTCUTS.findField,
      ),
    ).toBe(false)
  })

  it('is listed under Records', () => {
    const row = shortcutRows([], true).find(
      (each) => each.title === 'Find a field',
    )
    expect(row).toMatchObject({ group: 'Records', keys: ['⌘', 'J'] })
  })

  it('follows Comment, on a computer only', () => {
    const keys = (canFindField) =>
      getPanelQuickActions({ canAttach: true, canFindField }).map(
        (action) => action.key,
      )
    expect(keys(true)).toEqual(['comment', 'findField', 'attach', 'copyLink'])
    expect(keys(false)).not.toContain('findField')
    const action = getPanelQuickActions({ canFindField: true })[1]
    expect(action).toMatchObject({
      icon: 'lucide-search',
      iconOnly: true,
      shortcut: SHORTCUTS.findField,
    })
  })
})
