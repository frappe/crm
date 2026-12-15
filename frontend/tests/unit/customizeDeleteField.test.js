import { describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'

const resource = reactive({ data: null, setData: vi.fn(), reload: vi.fn() })
const store = vi.hoisted(() => ({
  getFieldUsage: vi.fn(),
  deleteCustomField: vi.fn(),
}))
vi.mock('@/components/CustomizeDialog/layoutStore', () => ({
  createLayoutResource: () => resource,
  getDefaultLayout: vi.fn(),
  resetLayout: vi.fn(),
  saveLayout: vi.fn(),
  ...store,
}))
vi.mock('@/components/GenericRecord/customize/menuFocus', () => ({
  afterMenuCloses: (callback) => callback(),
}))
const ui = vi.hoisted(() => ({ danger: vi.fn(), error: vi.fn() }))
vi.mock('frappe-ui', async (importOriginal) => ({
  ...(await importOriginal()),
  dialog: { danger: ui.danger },
  toast: { error: ui.error, success: vi.fn() },
}))

const { useLayoutEditor } = await import(
  '@/components/CustomizeDialog/useLayoutEditor'
)
const { useAddField } = await import('@/components/CustomizeDialog/useAddField')
const { useEditorMenus } = await import(
  '@/components/CustomizeDialog/editorMenus'
)
const { getValuesSentence } = await import(
  '@/components/CustomizeDialog/deleteField'
)

const field = (fieldname, extra = {}) => ({
  fieldname,
  label: fieldname,
  fieldtype: 'Data',
  options: '',
  hidden: 0,
  is_custom_field: false,
  can_delete: false,
  cannot_delete_reason: 'Only a custom field can be deleted',
  ...extra,
})
const CUSTOM = {
  is_custom_field: true,
  can_delete: true,
  cannot_delete_reason: '',
}

function setUp() {
  resource.data = {
    sections: [
      {
        name: 'deal',
        label: 'Deal',
        tab: '',
        columns: [
          { name: 'c1', label: '', fields: ['status', 'tier'] },
          { name: 'c2', label: '', fields: ['website'] },
        ],
      },
    ],
    tabs: [],
    fields: [
      field('status'),
      field('website'),
      field('tier', CUSTOM),
      field('referral', CUSTOM),
      field('erp_id', {
        is_custom_field: true,
        cannot_delete_reason: 'Added by an app',
      }),
    ],
    can_change_fields: true,
  }
  const editor = useLayoutEditor({ type: 'Details', doctype: 'CRM Deal' })
  const menus = useEditorMenus(editor, 'Details', useAddField(editor))
  return { editor, menus }
}

const items = (menu) => menu.flatMap((group) => group.options ?? [group])
const deleteItem = (menu) =>
  items(menu).find((one) => one.label === 'Delete field…')

describe('Customize dialog: Delete field…', () => {
  it('is last and red in a saved custom field’s menu, and nowhere else', () => {
    const { editor, menus } = setUp()
    const menu = menus.fieldMenu('tier')
    expect(menu.at(-1).options).toEqual([deleteItem(menu)])
    expect(deleteItem(menu)).toMatchObject({ theme: 'red', disabled: false })
    expect(deleteItem(menus.fieldMenu('status'))).toBeUndefined()

    editor.createField('Data')
    const key = editor.state.newFields[0]
    expect(deleteItem(menus.fieldMenu(key))).toBeUndefined()
  })

  it('is in the menu of a custom doctype’s own field, which the API lets go', () => {
    const { editor, menus } = setUp()
    Object.assign(editor.state.fields.website, {
      can_delete: true,
      cannot_delete_reason: '',
    })
    expect(deleteItem(menus.fieldMenu('website'))).toMatchObject({
      theme: 'red',
      disabled: false,
    })
  })

  it('a field Frappe would not delete shows it disabled, with the reason', () => {
    const { menus } = setUp()
    const item = deleteItem(menus.addRowMenu('erp_id'))
    expect(item.disabled).toBe(true)
    expect(item.theme).toBeUndefined()
    expect(item.slots.suffix().children).toBe('Added by an app')
  })

  it('a list row of a custom field ends with it', () => {
    const { menus } = setUp()
    const menu = menus.addRowMenu('referral')
    expect(menu.map((group) => group.group)).toEqual(['add', 'delete'])
    expect(deleteItem(menus.addRowMenu('status'))).toBeUndefined()
  })

  it('asks with the record count, then deletes and keeps the other changes', async () => {
    const { editor, menus } = setUp()
    editor.state.fields.website.label = 'Web'
    store.getFieldUsage.mockResolvedValue({
      label: 'tier',
      can_delete: true,
      records_with_value: 128,
    })
    deleteItem(menus.fieldMenu('tier')).onClick()
    await vi.waitFor(() => expect(ui.danger).toHaveBeenCalled())

    const confirm = ui.danger.mock.calls[0][0]
    expect(confirm.title).toBe('Delete tier?')
    expect(confirm.message).toContain('128 Deal records have a value')
    expect(confirm.message).toContain('Your other changes stay as they are.')
    await confirm.onConfirm()

    expect(store.deleteCustomField).toHaveBeenCalledWith(editor.part, 'tier')
    expect(editor.state.fields.tier).toBeUndefined()
    expect(editor.state.sections[0].columns[0].fields).toEqual(['status'])
    // the label change is still there to save, and only it
    expect(editor.isDirty.value).toBe(true)
    editor.state.fields.website.label = 'website'
    expect(editor.isDirty.value).toBe(false)
    expect(resource.reload).toHaveBeenCalled()
  })

  it('says how many records keep a value', () => {
    expect(getValuesSentence(0, 'Deal')).toBe(
      'No Deal record has a value in it.',
    )
    expect(getValuesSentence(1, 'Deal')).toContain('1 Deal record has a value')
  })
})
