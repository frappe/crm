import { createApp, h, nextTick, reactive } from 'vue'
import {
  ALWAYS,
  EMPTY,
  NEVER,
  getConditionKinds,
  getPickChanges,
  getSectionVisibleKind,
  getSwitch,
} from '@/components/CustomizeDialog/conditionPresets'
import { useEditorMenus } from '@/components/CustomizeDialog/editorMenus'
import { toFormLayout } from '@/fieldKit/formLayout'
import {
  fieldsToFill,
  hasShownSection,
  isSectionShown,
} from '@/utils/fieldTransforms'
import { getDetailsSections } from '@/utils/recordPagePhone'

const { default: SectionHead } = await import(
  '@/components/CustomizeDialog/SectionHead.vue'
)

const won = 'eval:doc.status == "Won"'
const FIELDS = {
  status: {
    fieldname: 'status',
    label: 'Status',
    fieldtype: 'Select',
    options: 'Open\nWon',
    hidden: 0,
  },
  website: { fieldname: 'website', label: 'Website', fieldtype: 'Data' },
}

describe('Customize dialog: a section’s Visible', () => {
  const kind = getSectionVisibleKind()

  it('lists Always as no condition and Never as its switch', () => {
    expect(kind.empty).toBe('Always')
    expect(getSwitch(kind)).toEqual({
      pick: NEVER,
      label: 'Never',
      off: false,
      on: true,
    })
    // a field's switch is unchanged
    const required = getConditionKinds()[1]
    expect(getSwitch(required)).toEqual({
      pick: ALWAYS,
      label: 'Always',
      off: 0,
      on: 1,
    })
  })

  it('Never hides the section and keeps the saved condition', () => {
    expect(getPickChanges(kind, false, NEVER)).toEqual([['hidden', true]])
  })

  it('Always clears both', () => {
    expect(getPickChanges(kind, true, EMPTY)).toEqual([
      ['hidden', false],
      ['depends_on', ''],
    ])
    expect(getPickChanges(kind, false, EMPTY)).toEqual([['depends_on', '']])
  })

  it('a condition shows the section again and sets the text', () => {
    expect(getPickChanges(kind, true, won)).toEqual([
      ['hidden', false],
      ['depends_on', won],
    ])
  })
})

describe('Customize dialog: the section menu’s Visible switch', () => {
  const section = reactive({ name: 's', label: 'Deal', columns: [] })
  const editor = {
    isForm: true,
    state: { sections: [section], tabs: [], canChangeFields: false },
    tabs: { siblingsOf: () => [section], openTab: { value: null } },
  }
  const visibleSwitch = () =>
    useEditorMenus(editor, 'Details')
      .sectionMenu(section)
      .find((item) => item.group === 'switches').options[0]

  it('is on while the section shows; off hides it, on shows it again', () => {
    expect(visibleSwitch().switchValue).toBe(true)
    visibleSwitch().onClick(false)
    expect(section.hidden).toBe(true)
    expect(visibleSwitch().switchValue).toBe(false)
    visibleSwitch().onClick(true)
    expect(section.hidden).toBe(false)
  })
})

describe('Customize dialog: a section’s title line', () => {
  function mount(section) {
    const root = document.createElement('div')
    document.body.append(root)
    const app = createApp({
      render: () => h(SectionHead, { section, menu: [], fields: FIELDS }),
    })
    app.config.globalProperties.__ = __
    app.config.warnHandler = () => {}
    app.mount(root)
    return { root, unmount: () => (app.unmount(), root.remove()) }
  }

  it('draws a hidden section with a gray title and a Hidden badge', async () => {
    const { root, unmount } = mount({ name: 's', label: 'Org', hidden: true })
    await nextTick()
    expect(root.textContent).toContain('Hidden')
    expect(root.querySelector('.truncate').className).toContain(
      'text-ink-gray-5',
    )
    expect(root.querySelector('.lucide-split')).toBeNull()
    unmount()
  })

  it('marks a section with a condition, saying it as a sentence', async () => {
    const { root, unmount } = mount({
      name: 's',
      label: 'Won',
      depends_on: won,
    })
    await nextTick()
    expect(root.textContent).not.toContain('Hidden')
    expect(root.querySelector('.truncate').className).not.toContain(
      'text-ink-gray-5',
    )
    expect(root.querySelector('.lucide-split').getAttribute('aria-label')).toBe(
      'Visible if Status is Won',
    )
    unmount()
  })

  it('draws a plain section as before', async () => {
    const { root, unmount } = mount({ name: 's', label: 'Deal' })
    await nextTick()
    expect(root.textContent).not.toContain('Hidden')
    expect(root.querySelector('.lucide-split')).toBeNull()
    unmount()
  })
})

describe('Record page: a section’s condition', () => {
  const tabs = [
    {
      name: 't',
      sections: [
        { name: 'deal', columns: [{ fields: [] }] },
        { name: 'won', depends_on: won, columns: [{ fields: [] }] },
        { name: 'never', hidden: true, columns: [{ fields: [] }] },
      ],
    },
  ]
  const sectionsOf = (context) => toFormLayout(tabs, context)[0].sections

  const hiddenOf = (context) => sectionsOf(context).map((one) => one.hidden)

  it('decides the condition against the doc and hands the kit the result', () => {
    expect(hiddenOf({ doc: { status: 'Open' } })).toEqual([false, true, true])
    expect(hiddenOf({ doc: { status: 'Won' } })).toEqual([false, false, true])
    expect(sectionsOf({ doc: {} }).every((one) => !one.dependsOn)).toBe(true)
  })

  it("lets a script's hidden win over the condition", () => {
    const sections = sectionsOf({
      doc: {},
      containerOverrides: { won: { hidden: false } },
    })
    expect(sections[1].dependsOn).toBeUndefined()
    expect(sections[1].hidden).toBe(false)
  })

  it('draws every section in the layout preview', () => {
    expect(hiddenOf({ doc: {}, preview: true })).toEqual([false, false, true])
  })

  it('shows a section that is not hidden and whose condition holds', () => {
    expect(isSectionShown({}, {})).toBe(true)
    expect(isSectionShown({ hidden: true }, {})).toBe(false)
    expect(isSectionShown({ depends_on: won }, { status: 'Open' })).toBe(false)
    expect(isSectionShown({ depends_on: won }, { status: 'Won' })).toBe(true)
  })

  it('leaves the fields of a section that does not show out of a create check', () => {
    const field = (fieldname) => ({ fieldname, fieldtype: 'Data', reqd: 1 })
    const createTabs = [
      {
        sections: [
          { columns: [{ fields: [field('title')] }] },
          { depends_on: won, columns: [{ fields: [field('lost')] }] },
          { hidden: true, columns: [{ fields: [field('org')] }] },
        ],
      },
    ]
    const names = (doc) =>
      fieldsToFill(createTabs, doc).map((one) => one.fieldname)
    expect(names({ status: 'Open' })).toEqual(['title'])
    expect(names({ status: 'Won' })).toEqual(['title', 'lost'])
  })
})

describe('Record page: every section hidden', () => {
  const field = (fieldname) => ({ fieldname, fieldtype: 'Data' })
  const tabs = (hidden) => [
    {
      name: 'details',
      sections: [
        { name: 'a', hidden, columns: [{ fields: [field('city')] }] },
        {
          name: 'b',
          depends_on: 'eval:doc.status == "Won"',
          columns: [{ fields: [field('reason')] }],
        },
      ],
    },
  ]

  it('has no section to show, so the Details tab and sheet show an empty state', () => {
    expect(hasShownSection(tabs(true), { status: 'Open' })).toBe(false)
    expect(hasShownSection(tabs(false), { status: 'Open' })).toBe(true)
    expect(hasShownSection(tabs(true), { status: 'Won' })).toBe(true)
    expect(hasShownSection([], {})).toBe(false)
  })

  it('keeps a hidden section in the phone sheet’s list, so the check sees it', () => {
    const sections = getDetailsSections([], tabs(true))
    expect(hasShownSection([{ sections }], { status: 'Open' })).toBe(false)
  })
})
