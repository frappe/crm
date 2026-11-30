import {
  SHOWN_QUICK_ACTIONS,
  canCreateRecord,
  getDetailsBlocks,
  getDetailsSections,
  getDuplicateValues,
  getFieldAction,
  getHeaderActionGroups,
  getLinkedListGroup,
  getNewLinkedValues,
  getQuickActions,
  getSwipeStep,
} from '@/utils/recordPagePhone'
import { describe, expect, it } from 'vitest'

const keys = (actions) => actions.map((action) => action.key)

describe('getQuickActions', () => {
  it('keeps Details, Comment and Attach for any doctype', () => {
    expect(keys(getQuickActions({ canAttach: true }))).toEqual([
      'details',
      'comment',
      'attach',
    ])
  })

  it('adds Email, Note and Task only where the doctype has them', () => {
    const actions = getQuickActions({
      canEmail: true,
      canNote: true,
      canTask: true,
      canAttach: true,
    })
    expect(keys(actions)).toEqual([
      'details',
      'email',
      'comment',
      'note',
      'task',
      'attach',
    ])
    // the bar shows four; Task and Attach go to More
    expect(keys(actions.slice(SHOWN_QUICK_ACTIONS))).toEqual(['task', 'attach'])
  })

  it('leaves Attach out of a read-only record', () => {
    expect(keys(getQuickActions({ canAttach: false }))).not.toContain('attach')
  })
})

const field = (fieldname, label = fieldname) => ({ fieldname, label })
const section = (label, fields, extra = {}) => ({
  label,
  columns: [{ fields }],
  ...extra,
})

describe('getDetailsSections', () => {
  it('puts the side panel first and drops the fields it already shows', () => {
    const panel = [section('Contact', [field('email', 'Email')])]
    const layout = [
      {
        label: 'Details',
        sections: [
          section('', [field('email'), field('phone')]),
          section('Notes', [field('notes', 'Notes')]),
        ],
      },
    ]
    const sections = getDetailsSections(panel, layout)
    expect(
      sections.map((s) => s.columns[0].fields.map((f) => f.fieldname)),
    ).toEqual([['email'], ['phone'], ['notes']])
    expect(sections.every((s) => s.opened && !s.collapsible)).toBe(true)
  })

  it('hides headings that say Details or repeat their only field', () => {
    const sections = getDetailsSections(
      [],
      [
        {
          label: 'Details',
          sections: [
            section('', [field('a'), field('b')]),
            section('Notes', [field('notes', 'Notes')]),
            section('Contact', [field('email'), field('phone')]),
          ],
        },
      ],
    )
    expect(sections.map((s) => s.hideLabel)).toEqual([true, true, false])
  })

  it('leaves out sections with no fields left', () => {
    const panel = [section('Contact', [field('email')])]
    const layout = [{ sections: [section('Again', [field('email')])] }]
    expect(getDetailsSections(panel, layout)).toHaveLength(1)
  })

  it("keeps a script's component section, with its heading", () => {
    const panel = [{ name: 'score', label: 'Score', component: {} }]
    const [score] = getDetailsSections(panel, [])
    expect(score.name).toBe('score')
    expect(score.hideLabel).toBe(false)
  })
})

describe('getSwipeStep', () => {
  it('steps forward on a left swipe and back on a right swipe', () => {
    expect(getSwipeStep(-120, 10)).toBe(1)
    expect(getSwipeStep(120, -10)).toBe(-1)
  })

  it('ignores short or mostly vertical moves', () => {
    expect(getSwipeStep(-40, 0)).toBe(0)
    expect(getSwipeStep(-100, 80)).toBe(0)
  })
})

describe('getDuplicateValues', () => {
  it('copies values without the link to the original', () => {
    const meta = {
      fields: [
        { fieldname: 'title', fieldtype: 'Data' },
        { fieldname: 'ref', fieldtype: 'Data', no_copy: 1 },
      ],
    }
    const doc = { doctype: 'Order', name: 'O-1', title: 'Yarn', ref: 'X' }
    const values = getDuplicateValues(meta, doc, () => ({ fields: [] }))
    expect(values).toEqual({ doctype: 'Order', title: 'Yarn' })
  })
})

describe('getFieldAction', () => {
  it('calls a phone number', () => {
    expect(
      getFieldAction({ fieldtype: 'Data', options: 'Phone' }, '+91 98450 12345')
        .href,
    ).toBe('tel:+919845012345')
  })

  it('opens a website, adding https when it is missing', () => {
    const url = { fieldtype: 'Data', options: 'URL' }
    expect(getFieldAction(url, 'sundaram.example').href).toBe(
      'https://sundaram.example',
    )
    expect(getFieldAction(url, 'http://a.example').href).toBe(
      'http://a.example',
    )
  })

  it("writes an email from the record's composer, else the mail app", () => {
    const email = { fieldtype: 'Data', options: 'Email' }
    expect(getFieldAction(email, 'a@b.example', { canEmail: true })).toEqual(
      expect.objectContaining({ composer: true }),
    )
    expect(getFieldAction(email, 'a@b.example').href).toBe('mailto:a@b.example')
  })

  it('has no action for an empty value or a plain field', () => {
    expect(getFieldAction({ options: 'Phone' }, '  ')).toBeNull()
    expect(getFieldAction({ fieldtype: 'Data' }, 'hello')).toBeNull()
  })
})

describe('getHeaderActionGroups', () => {
  const labels = (groups) =>
    groups.map((group) => [
      group.group,
      group.hideLabel,
      group.options.map((option) => option.label),
    ])

  it('puts plain actions first, then each heading with its items', () => {
    const groups = getHeaderActionGroups([
      { label: 'Send quote' },
      { group: 'Billing', hideLabel: true, items: [{ label: 'Mark paid' }] },
      { label: 'Share', items: [{ label: 'By email' }] },
      { group: 'PDF', buttonLabel: 'Export', items: [{ label: 'Invoice' }] },
      { group: 'CSV', buttonLabel: 'Export', items: [{ label: 'Lines' }] },
      { label: 'Recalculate' },
    ])
    expect(labels(groups)).toEqual([
      ['Actions', true, ['Send quote', 'Recalculate']],
      ['Billing', true, ['Mark paid']],
      ['Share', false, ['By email']],
      ['Export', false, ['Invoice', 'Lines']],
    ])
  })

  it('puts a grouped action without items under its group', () => {
    const groups = getHeaderActionGroups([{ label: 'Archive', group: 'Admin' }])
    expect(labels(groups)).toEqual([['Admin', false, ['Archive']]])
  })

  it('runs an action with a close callback', () => {
    let closed = null
    const [group] = getHeaderActionGroups([
      { label: 'Run', onClick: (close) => (closed = typeof close) },
    ])
    group.options[0].onClick()
    expect(closed).toBe('function')
  })

  it('has no groups without actions', () => {
    expect(getHeaderActionGroups([])).toEqual([])
  })
})

describe('getLinkedListGroup', () => {
  const route = (doctype, name) => `/${doctype}/${name}`

  it('titles rows by the title field and fills the link on create', () => {
    const group = getLinkedListGroup(
      { doctype: 'Contract', fieldname: 'order', value: 'O-1' },
      {
        records: [{ name: 'C-1', title: 'First' }, { name: 'C-2' }],
        total: 7,
      },
      'title',
      route,
    )
    expect(group).toEqual({
      doctype: 'Contract',
      records: [
        { reference_docname: 'C-1', title: 'First', route: '/Contract/C-1' },
        { reference_docname: 'C-2', title: 'C-2', route: '/Contract/C-2' },
      ],
      total: 7,
      newValues: { order: 'O-1' },
    })
  })

  it('is an empty group before the list loads', () => {
    const group = getLinkedListGroup(
      { doctype: 'Contract', fieldname: 'order', value: 'O-1' },
      null,
      null,
      route,
    )
    expect(group.records).toEqual([])
    expect(group.total).toBe(0)
  })
})

describe('getDetailsBlocks', () => {
  it('keeps field sections together and a component section apart', () => {
    const component = {}
    const blocks = getDetailsBlocks([
      { name: 'a', hideBorder: true },
      { name: 'b' },
      { name: 'score', component },
      { name: 'c', hideBorder: true },
    ])
    expect(blocks).toEqual([
      { key: 'a', sections: [{ name: 'a', hideBorder: true }, { name: 'b' }] },
      { key: 'score', section: { name: 'score', component } },
      { key: 'c', sections: [{ name: 'c', hideBorder: true }] },
    ])
  })
})

describe('canCreateRecord', () => {
  it('needs create permission on the doctype', () => {
    expect(canCreateRecord(true)).toBe(true)
    expect(canCreateRecord(false)).toBe(false)
    expect(canCreateRecord(undefined, { in_create: 0 })).toBe(false)
  })

  it('is off for a doctype marked "User Cannot Create"', () => {
    expect(canCreateRecord(true, { in_create: 1 })).toBe(false)
    expect(canCreateRecord(true, { in_create: 0 })).toBe(true)
  })
})

describe('getNewLinkedValues', () => {
  it('fills the Link field that points to the record', () => {
    const fields = [
      { fieldname: 'customer', fieldtype: 'Link', options: 'Customer' },
      { fieldname: 'order', fieldtype: 'Link', options: 'Order' },
    ]
    expect(getNewLinkedValues(fields, 'Order', 'O-1')).toEqual({
      order: 'O-1',
    })
  })

  it('falls back to a Dynamic Link pair', () => {
    const fields = [
      { fieldname: 'reference_doctype', fieldtype: 'Link', options: 'DocType' },
      {
        fieldname: 'reference_name',
        fieldtype: 'Dynamic Link',
        options: 'reference_doctype',
      },
    ]
    expect(getNewLinkedValues(fields, 'Order', 'O-1')).toEqual({
      reference_doctype: 'Order',
      reference_name: 'O-1',
    })
  })

  it('is null when nothing can point to the record', () => {
    expect(getNewLinkedValues(undefined, 'Order', 'O-1')).toBeNull()
  })
})
