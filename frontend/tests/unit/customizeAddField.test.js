import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'

const resource = reactive({ data: null, setData: vi.fn() })
vi.mock('@/components/CustomizeDialog/layoutStore', () => ({
  createLayoutResource: () => resource,
  getDefaultLayout: vi.fn(),
  resetLayout: vi.fn(),
  saveLayout: vi.fn(),
}))
// the menus open the picker once the menu has closed: at once here
vi.mock('@/components/GenericRecord/customize/menuFocus', () => ({
  afterMenuCloses: (callback) => callback(),
}))

const { useLayoutEditor } = await import(
  '@/components/CustomizeDialog/useLayoutEditor'
)
const { useAddField } = await import('@/components/CustomizeDialog/useAddField')
const { useEditorMenus } = await import(
  '@/components/CustomizeDialog/editorMenus'
)

const field = (fieldname, fieldtype = 'Data') => ({
  fieldname,
  label: fieldname,
  fieldtype,
  options: '',
  hidden: 0,
})
const column = (name, fields) => ({ name, label: '', fields })
const section = (name, columns) => ({
  name,
  label: name,
  tab: '',
  collapsed: false,
  columns,
})

function layout(sections, extraFields = ['phone', 'email', 'city']) {
  const placed = sections.flatMap((one) =>
    one.columns.flatMap((col) => col.fields),
  )
  return {
    sections,
    tabs: [],
    fields: [...placed, ...extraFields].map((name) => field(name)),
    can_change_fields: true,
  }
}

function setUp(part, sections) {
  resource.data = layout(sections)
  const editor = useLayoutEditor(part)
  const picker = useAddField(editor)
  const menus = useEditorMenus(editor, 'Details', picker)
  return { editor, picker, menus }
}

const DETAILS = { type: 'Details', doctype: 'CRM Deal' }
const SIDE_PANEL = { type: 'Side Panel', doctype: 'CRM Deal' }

// a menu item by its label, in a menu of groups
const item = (menu, label) =>
  menu.flatMap((group) => group.options).find((one) => one.label === label)
const fieldsOf = (editor, sectionIndex) =>
  editor.state.sections[sectionIndex].columns.map((col) => col.fields)

describe('Customize dialog: Add field', () => {
  let details
  beforeEach(() => {
    details = setUp(DETAILS, [
      section('deal', [
        column('c1', ['status', 'owner']),
        column('c2', ['amount']),
      ]),
      section('org', [column('c3', ['website'])]),
    ])
  })

  it('from a section’s button: the end of its last column', () => {
    const { editor, picker } = details
    picker.open({ section: 'deal' })
    picker.pickField('phone')
    expect(fieldsOf(editor, 0)).toEqual([
      ['status', 'owner'],
      ['amount', 'phone'],
    ])
  })

  it('from a column’s button: the end of that column, open under that button', () => {
    const { editor, picker } = details
    const deal = editor.state.sections[0]
    picker.open({ section: 'deal', column: 0 })
    expect(picker.isOpenIn(deal, 0)).toBe(true)
    expect(picker.isOpenIn(deal, 1)).toBe(false)
    picker.pickField('phone')
    expect(fieldsOf(editor, 0)).toEqual([
      ['status', 'owner', 'phone'],
      ['amount'],
    ])
  })

  it('from a field’s menu: just below that field', () => {
    const { editor, menus } = details
    item(menus.fieldMenu('status'), 'Add field below').onClick()
    details.picker.pickField('phone')
    expect(fieldsOf(editor, 0)[0]).toEqual(['status', 'phone', 'owner'])
  })

  it('from a column’s menu: the end of that column', () => {
    const { editor, menus, picker } = details
    const deal = editor.state.sections[0]
    item(menus.columnMenu(deal, 0), 'Add field').onClick()
    picker.pickField('phone')
    expect(fieldsOf(editor, 0)).toEqual([
      ['status', 'owner', 'phone'],
      ['amount'],
    ])
  })

  it('from a section’s menu: the end of its last column', () => {
    const { editor, menus, picker } = details
    item(menus.sectionMenu(editor.state.sections[1]), 'Add field').onClick()
    picker.pickField('phone')
    expect(fieldsOf(editor, 1)).toEqual([['website', 'phone']])
  })

  it('stays open, and the next field lands below the one just added', () => {
    const { editor, menus, picker } = details
    item(menus.fieldMenu('status'), 'Add field below').onClick()
    picker.pickField('phone')
    picker.pickField('email')
    expect(fieldsOf(editor, 0)[0]).toEqual([
      'status',
      'phone',
      'email',
      'owner',
    ])
    expect(picker.isOpenIn(editor.state.sections[0])).toBe(true)
    expect(editor.fieldsToAdd.value.map((one) => one.fieldname)).toEqual([
      'city',
    ])
  })

  it('a type makes a new field at the spot, selected, and closes the picker', () => {
    const { editor, menus, picker } = details
    item(menus.fieldMenu('owner'), 'Add field below').onClick()
    picker.pickType('Date')
    const [key] = editor.state.newFields
    expect(fieldsOf(editor, 0)[0]).toEqual(['status', 'owner', key])
    expect(editor.state.fields[key].fieldtype).toBe('Date')
    expect(editor.selection.value).toEqual({
      kind: 'field',
      fieldname: key,
      focusLabel: true,
    })
    expect(picker.spot.value).toBe(null)
  })

  it('a new field taken off the layout is deleted, not listed to add', async () => {
    const { editor, menus, picker } = details
    item(menus.fieldMenu('owner'), 'Add field below').onClick()
    picker.pickType('Date')
    const [key] = editor.state.newFields
    // a saved field only leaves this layout; a new one is deleted
    expect(item(menus.fieldMenu('owner'), 'Delete field')).toBeUndefined()
    item(menus.fieldMenu(key), 'Delete field').onClick()
    await nextTick()
    expect(editor.state.newFields).toEqual([])
    expect(editor.state.fields[key]).toBeUndefined()
    expect(editor.fieldsToAdd.value.map((one) => one.fieldname)).not.toContain(
      key,
    )
    expect(menus.fieldMenu(key)).toEqual([])
  })

  it('shows the 2px line at the spot while it is open', () => {
    const { editor, picker } = details
    const deal = editor.state.sections[0]
    picker.open({ fieldname: 'status' })
    expect(picker.isLandingAt(deal, 0, 1)).toBe(true)
    picker.close()
    expect(picker.landing.value).toBe(null)
  })

  it('puts the items where the menus have them', () => {
    const { editor, menus } = details
    const deal = editor.state.sections[0]
    const groups = (menu) => menu.map((group) => group.group)
    expect(groups(menus.fieldMenu('status'))).toEqual([
      'move',
      'add',
      'switches',
      'remove',
    ])
    expect(groups(menus.columnMenu(deal, 0))).toEqual(['move', 'add', 'remove'])
    const sectionItems = menus
      .sectionMenu(deal)
      .find((group) => group.group === 'section')
      .options.map((one) => one.label)
    expect(sectionItems).toEqual([
      'Rename',
      'Columns',
      'Add field',
      'Add column',
      'Add section below',
      'Remove section',
    ])
  })
})

describe('Customize dialog: the end of a section', () => {
  let parts
  beforeEach(() => {
    parts = setUp(DETAILS, [
      section('empty', [column('c1', []), column('c2', []), column('c3', [])]),
      section('later', [column('c4', []), column('c5', ['website'])]),
      section('single', [column('c6', [])]),
    ])
  })

  it('lands in the first column while every column is empty', () => {
    const { editor, menus, picker } = parts
    const empty = editor.state.sections[0]
    item(menus.sectionMenu(empty), 'Add field').onClick()
    expect(picker.spot.value.column).toBe(0)
    picker.close()
    picker.open({ section: 'empty' })
    expect(picker.isOpenIn(empty, 0)).toBe(true)
    expect(picker.isLandingAt(empty, 0, 0)).toBe(true)
    picker.pickField('phone')
    expect(fieldsOf(editor, 0)).toEqual([['phone'], [], []])
    // the next field lands below it, in the same column
    picker.pickField('email')
    expect(fieldsOf(editor, 0)).toEqual([['phone', 'email'], [], []])
  })

  it('lands at the end of the last column once a later column has fields', () => {
    const { editor, picker } = parts
    picker.open({ section: 'later' })
    picker.pickField('phone')
    expect(fieldsOf(editor, 1)).toEqual([[], ['website', 'phone']])
  })

  it('a click in Fields to add, its line and a new type follow the same rule', () => {
    const { editor, menus, picker } = parts
    const [empty, later] = editor.state.sections
    editor.select.section(empty)
    editor.isPreviewing.value = true
    expect(picker.isLandingAt(empty, 0, 0)).toBe(true)
    editor.addField('phone')
    expect(fieldsOf(editor, 0)).toEqual([['phone'], [], []])
    menus
      .addRowMenu('email')
      .find((one) => one.label === 'Add to later')
      .onClick()
    expect(fieldsOf(editor, 1)).toEqual([[], ['website', 'email']])
    editor.state.sections[0].columns[0].fields = []
    editor.select.section(empty)
    editor.createField('Date')
    const [key] = editor.state.newFields
    expect(fieldsOf(editor, 0)).toEqual([[key], [], []])
    expect(later.columns[0].fields).toEqual([])
  })

  it('a section with one column lands in it', () => {
    const { editor, picker } = parts
    const single = editor.state.sections[2]
    picker.open({ section: 'single' })
    expect(picker.isLandingAt(single, 0, 0)).toBe(true)
    picker.pickField('phone')
    expect(fieldsOf(editor, 2)).toEqual([['phone']])
  })
})

describe('Customize dialog: Add field in the side panel', () => {
  let panel
  beforeEach(() => {
    panel = setUp(SIDE_PANEL, [
      section('details', [column('c1', ['status', 'owner'])]),
      section('org', [column('c2', ['website'])]),
    ])
  })

  it('from a row’s menu: below that row', () => {
    const { editor, menus, picker } = panel
    item(menus.fieldMenu('status'), 'Add field below').onClick()
    picker.pickField('phone')
    expect(fieldsOf(panel.editor, 0)).toEqual([['status', 'phone', 'owner']])
    expect(editor.state.sections[1].columns[0].fields).toEqual(['website'])
  })

  it('from a section’s button or menu: its end', () => {
    const { editor, menus, picker } = panel
    picker.open({ section: 'org' })
    picker.pickField('phone')
    item(menus.sectionMenu(editor.state.sections[0]), 'Add field').onClick()
    picker.pickField('email')
    expect(fieldsOf(editor, 0)).toEqual([['status', 'owner', 'email']])
    expect(fieldsOf(editor, 1)).toEqual([['website', 'phone']])
  })

  it('has no column items', () => {
    const items = panel.menus
      .sectionMenu(panel.editor.state.sections[0])
      .find((group) => group.group === 'section')
      .options.map((one) => one.label)
    expect(items).toEqual([
      'Rename',
      'Add field',
      'Add section below',
      'Remove section',
    ])
  })
})
