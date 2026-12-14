import {
  SHOWN_QUICK_ACTIONS,
  canCreateRecord,
  getDetailsSections,
  getDuplicateValues,
  getFieldAction,
  getNewLinkedValues,
  getQuickActions,
  getSwipeStep,
  splitPhoneSections,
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

  it('drops a column the panel emptied, and keeps one that was empty already', () => {
    const panel = [section('Contact', [field('email')])]
    const layout = [
      {
        sections: [
          {
            name: 'two',
            columns: [
              { name: 'left', fields: [field('notes')] },
              { name: 'right', fields: [field('email')] },
              { name: 'spacer', fields: [] },
            ],
          },
        ],
      },
    ]
    const [, two] = getDetailsSections(panel, layout)
    expect(two.columns.map((column) => column.name)).toEqual(['left', 'spacer'])
  })

  it("leaves out a script's component section: it is a glance row or a tab", () => {
    const panel = [
      { name: 'score', label: 'Score', component: {} },
      section('Contact', [field('email')]),
    ]
    expect(getDetailsSections(panel, []).map((s) => s.label)).toEqual([
      'Contact',
    ])
  })
})

describe('splitPhoneSections', () => {
  const component = {}

  it('shows the first two glance sections as rows, the rest as tabs', () => {
    const { glances, tabs } = splitPhoneSections([
      { name: 'sla', title: 'SLA', phone: 'glance', component },
      { name: 'score', label: 'Score', component },
      { name: 'next', phone: 'glance', component },
      { name: 'extra', label: 'Extra', phone: 'glance', component },
    ])
    expect(glances.map((s) => s.name)).toEqual(['sla', 'next'])
    expect(tabs.map((t) => [t.name, t.value])).toEqual([
      ['Score', 'score'],
      ['Extra', 'extra'],
    ])
  })

  it('leaves field sections to the Details sheet', () => {
    const fields = section('Contact', [field('email')])
    expect(splitPhoneSections([fields])).toEqual({ glances: [], tabs: [] })
  })

  it("gives a section's tab the section and its props", () => {
    const score = {
      name: 'score',
      component,
      icon: 'lucide-star',
      props: { max: 5 },
    }
    const [tab] = splitPhoneSections([score]).tabs
    expect(tab).toMatchObject({
      icon: 'lucide-star',
      component,
      panelSection: true,
    })
    expect(tab.props).toEqual({ section: score, max: 5 })
  })

  it("gives a section's tab its + and its count", () => {
    const action = { label: 'Add contact', run: () => {} }
    const [tab] = splitPhoneSections([
      { name: 'contacts', component, action, count: 3 },
    ]).tabs
    expect(tab).toMatchObject({ action, count: 3 })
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
