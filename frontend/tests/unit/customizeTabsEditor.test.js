import { describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'

const saveLayout = vi.fn((part, { sections, tabs }) =>
  Promise.resolve({ ...LAYOUT(), sections, tabs }),
)
vi.mock('@/components/CustomizeDialog/layoutStore', () => ({
  createLayoutResource: () => reactive({ data: LAYOUT(), setData: vi.fn() }),
  getDefaultLayout: vi.fn(),
  resetLayout: vi.fn(),
  saveLayout: (...args) => saveLayout(...args),
}))

const { useLayoutEditor } = await import(
  '@/components/CustomizeDialog/useLayoutEditor'
)

function LAYOUT() {
  const field = (fieldname) => ({
    fieldname,
    label: fieldname,
    fieldtype: 'Data',
  })
  return {
    tabs: [
      { name: 'a', label: 'Overview' },
      { name: 'b', label: 'More' },
    ],
    sections: [
      {
        name: 'one',
        label: 'Deal',
        tab: 'a',
        columns: [{ name: 'c1', label: '', fields: ['status'] }],
      },
      {
        name: 'two',
        label: 'Org',
        tab: 'b',
        columns: [{ name: 'c2', label: '', fields: ['website'] }],
      },
    ],
    fields: ['status', 'website', 'notes'].map(field),
    can_change_fields: true,
  }
}
const part = { key: 'Details', type: 'Details', doctype: 'CRM Deal' }
const fieldsOf = (section) => section.columns.flatMap((column) => column.fields)

describe('Customize dialog editor with tabs', () => {
  it('lands a field from the panel in the open tab', () => {
    const editor = useLayoutEditor(part)
    const [, more] = editor.state.tabs
    editor.tabs.click(more)
    editor.addField('notes')
    expect(fieldsOf(editor.state.sections[1])).toEqual(['website', 'notes'])
  })

  it('adds a section, and a field into an emptied tab, on the open tab', () => {
    const editor = useLayoutEditor(part)
    const tab = editor.tabs.add()
    editor.removeSection(editor.tabs.shown.value[0])
    expect(editor.tabs.shown.value).toEqual([])
    editor.addField('notes')
    expect(editor.tabs.shown.value.map(fieldsOf)).toEqual([['notes']])
    editor.addSection()
    expect(editor.tabs.shown.value.map((s) => s.tab)).toEqual([
      tab.name,
      tab.name,
    ])
  })

  it('opens the tab of a field selected from elsewhere', () => {
    const editor = useLayoutEditor(part)
    editor.select.field('website')
    expect(editor.tabs.openTab.value.name).toBe('b')
  })

  it('steps a field only through its own tab’s sections', () => {
    const editor = useLayoutEditor(part)
    expect(editor.canStepField('status', 'down')).toBe(false)
    expect(editor.canStepField('website', 'up')).toBe(false)
  })

  it('counts a tab change as unsaved and saves the tabs in order, an empty one too', async () => {
    const editor = useLayoutEditor(part)
    expect(editor.isDirty.value).toBe(false)
    const tab = editor.tabs.add(editor.state.tabs[0])
    editor.removeSection(editor.tabs.shown.value[0])
    expect(editor.isDirty.value).toBe(true)
    editor.tabs.move(editor.state.tabs[2], -2)

    await editor.save()

    const sent = saveLayout.mock.calls.at(-1)[1]
    expect(sent.tabs.map((t) => t.name)).toEqual(['b', 'a', tab.name])
    expect(sent.sections.map((s) => [s.name, s.tab])).toEqual([
      ['one', 'a'],
      ['two', 'b'],
    ])
    expect(editor.isDirty.value).toBe(false)
  })

  it('a renamed tab saves its label under its old name', async () => {
    const editor = useLayoutEditor(part)
    editor.tabs.rename.save(editor.state.tabs[1], 'Pricing')
    expect(editor.isDirty.value).toBe(true)
    await editor.save()
    expect(saveLayout.mock.calls.at(-1)[1].tabs[1]).toEqual({
      name: 'b',
      label: 'Pricing',
    })
  })
})
