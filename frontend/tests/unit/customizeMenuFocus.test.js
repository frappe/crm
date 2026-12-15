import { describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'

const resource = reactive({ data: null, setData: vi.fn() })
vi.mock('@/components/CustomizeDialog/layoutStore', () => ({
  createLayoutResource: () => resource,
  getDefaultLayout: vi.fn(),
  resetLayout: vi.fn(),
  saveLayout: vi.fn(),
}))

const { useLayoutEditor } = await import(
  '@/components/CustomizeDialog/useLayoutEditor'
)
const { useAddField } = await import('@/components/CustomizeDialog/useAddField')
const { useEditorMenus } = await import(
  '@/components/CustomizeDialog/editorMenus'
)
const { useJustAddedInView } = await import(
  '@/components/CustomizeDialog/useJustAddedInView'
)

function setUp() {
  resource.data = {
    sections: [
      {
        name: 'deal',
        label: 'Deal',
        tab: '',
        columns: [{ name: 'c1', label: '', fields: ['status'] }],
      },
    ],
    tabs: [],
    fields: [{ fieldname: 'status', label: 'Status', fieldtype: 'Data' }],
    can_change_fields: true,
  }
  const editor = useLayoutEditor({ type: 'Details', doctype: 'CRM Deal' })
  const menus = useEditorMenus(editor, 'Details', useAddField(editor))
  return { editor, menus }
}

const item = (menu, label) =>
  menu.flatMap((group) => group.options).find((one) => one.label === label)

// the menu gives the focus back to its trigger as it closes
function menuGivesFocusBack() {
  const trigger = document.createElement('button')
  trigger.setAttribute('aria-haspopup', 'menu')
  document.body.appendChild(trigger)
  trigger.focus()
  trigger.remove()
}

describe('Customize dialog: menu items that start typing', () => {
  it('Add section below adds the section once the menu gave the focus back', () => {
    const { editor, menus } = setUp()
    item(
      menus.sectionMenu(editor.state.sections[0]),
      'Add section below',
    ).onClick()
    // not yet: the name input it opens would lose the focus to the menu's trigger
    expect(editor.state.sections).toHaveLength(1)
    menuGivesFocusBack()
    expect(editor.state.sections).toHaveLength(2)
    expect(editor.renaming.value).toBe(editor.state.sections[1].name)
  })

  it('scrolls a new section into view while its name is typed', async () => {
    const { editor } = setUp()
    const drawn = document.createElement('div')
    drawn.dataset.sectionName = 'later'
    drawn.scrollIntoView = vi.fn()
    document.body.appendChild(drawn)
    useJustAddedInView(editor)
    editor.renaming.value = 'later'
    await nextTick()
    await nextTick()
    expect(drawn.scrollIntoView).toHaveBeenCalled()
    drawn.remove()
  })
})
