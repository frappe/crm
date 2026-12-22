import { describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'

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
const { useEditorMenus } = await import(
  '@/components/CustomizeDialog/editorMenus'
)
const { sectionChip } = await import('@/components/CustomizeDialog/dragChip')
const { getDefaultLayout } = await import(
  '@/components/CustomizeDialog/layoutStore'
)
const moves = await import('@/components/CustomizeDialog/layoutMoves')
const { default: BlockHead } = await import(
  '@/components/CustomizeDialog/BlockHead.vue'
)
const { default: BlockProperties } = await import(
  '@/components/CustomizeDialog/BlockProperties.vue'
)

const INBOX_PANEL = { type: 'Inbox Panel', doctype: 'CRM Deal' }

const block = (name, label, hidden = false) => ({
  name,
  label,
  block: true,
  hidden,
})
const fieldSection = (name, fields) => ({
  name,
  label: name,
  tab: '',
  collapsed: false,
  hidden: false,
  columns: [{ name: `${name}_0`, label: '', fields: [...fields] }],
})
// a deal's Inbox Panel as get_form_layout gives it: blocks have no columns or tab
const deal = () => [
  block('sla', 'SLA'),
  block('contacts_section', 'Contacts'),
  fieldSection('org', ['organization', 'website']),
  fieldSection('deal', ['status']),
  block('tasks', 'Tasks'),
  block('other_deals', 'Other deals', true),
]

function setUp(sections = deal()) {
  const fields = ['organization', 'website', 'status', 'phone'].map(
    (fieldname) => ({ fieldname, label: fieldname, fieldtype: 'Data' }),
  )
  resource.data = { sections, tabs: [], fields, can_change_fields: false }
  const editor = useLayoutEditor(INBOX_PANEL)
  return { editor, menus: useEditorMenus(editor, 'Inbox panel') }
}

const byName = (editor, name) =>
  editor.state.sections.find((section) => section.name === name)
const labels = (menu) =>
  menu.flatMap((group) => group.options).map((item) => item.label)
const item = (menu, label) =>
  menu.flatMap((group) => group.options).find((one) => one.label === label)

describe('Customize dialog: Inbox Panel blocks in the editor', () => {
  it('loads each block with no columns on the panel’s one tab, unchanged', () => {
    const { editor } = setUp()
    expect(byName(editor, 'tasks')).toMatchObject({ columns: [], tab: '' })
    expect(editor.isDirty.value).toBe(false)
  })

  it('gives Reset’s blocks the same shape', async () => {
    const { editor } = setUp()
    getDefaultLayout.mockResolvedValue({ sections: deal(), tabs: [] })
    await editor.reset()
    expect(byName(editor, 'sla')).toMatchObject({ columns: [], tab: '' })
  })

  it('moves and hides a block as a section, and the editor has a change to save', () => {
    const { editor } = setUp()
    editor.moveSection(byName(editor, 'tasks'), -1)
    expect(editor.state.sections.map((section) => section.name)).toEqual([
      'sla',
      'contacts_section',
      'org',
      'tasks',
      'deal',
      'other_deals',
    ])
    expect(editor.isDirty.value).toBe(true)
  })

  it('never lands a field in a block', () => {
    const { editor } = setUp([block('sla', 'SLA'), fieldSection('org', [])])
    editor.addField('phone')
    expect(byName(editor, 'org').columns[0].fields).toEqual(['phone'])
    expect(byName(editor, 'sla').columns).toEqual([])
  })
})

describe('Customize dialog: a block’s menu', () => {
  it('has Hide and its moves only: no rename, columns, add field or remove', () => {
    const { editor, menus } = setUp()
    expect(labels(menus.sectionMenu(byName(editor, 'tasks')))).toEqual([
      'Hide',
      'Move up',
      'Move down',
    ])
    expect(labels(menus.sectionMenu(byName(editor, 'sla')))).toEqual([
      'Hide',
      'Move down',
    ])
  })

  it('Hide hides the block, Show shows it again', () => {
    const { editor, menus } = setUp()
    const tasks = byName(editor, 'tasks')
    item(menus.sectionMenu(tasks), 'Hide').onClick()
    expect(tasks.hidden).toBe(true)
    item(menus.sectionMenu(tasks), 'Show').onClick()
    expect(tasks.hidden).toBe(false)
  })

  it('leaves blocks out of Move to section', () => {
    const { menus } = setUp()
    const moveTo = item(menus.fieldMenu('organization'), 'Move to section')
    expect(moveTo.submenu.map((one) => one.label)).toEqual(['deal'])
  })

  it('drags with the block’s icon and a Built-in note', () => {
    const { editor } = setUp()
    expect(sectionChip(byName(editor, 'tasks'))).toEqual({
      'data-chip-label': 'Tasks',
      'data-chip-icon': 'lucide-square-check',
      'data-chip-note': 'Built-in',
    })
  })
})

describe('layoutMoves: fields step over blocks', () => {
  const sections = () =>
    moves.shapeBlocks([
      fieldSection('org', ['organization']),
      block('tasks', 'Tasks'),
      fieldSection('deal', ['status']),
      block('other_deals', 'Other deals'),
    ])

  it('steps a field into the next field section, past a block', () => {
    const shaped = sections()
    moves.stepField(shaped, 'organization', 'down')
    expect(shaped[2].columns[0].fields).toEqual(['organization', 'status'])
    moves.stepField(shaped, 'organization', 'up')
    expect(shaped[0].columns[0].fields).toEqual(['organization'])
  })

  it('stops where only blocks are left', () => {
    expect(moves.canStepField(sections(), 'status', 'down')).toBe(false)
    expect(moves.canStepField(sections(), 'organization', 'up')).toBe(false)
  })

  it('adds no field to a block', () => {
    const shaped = sections()
    moves.addField(shaped, 'phone', 1)
    moves.appendField(shaped, 'phone', 1)
    expect(shaped[1].columns).toEqual([])
  })
})

function mount(component, props) {
  const root = document.createElement('div')
  document.body.append(root)
  const app = createApp({ render: () => h(component, props) })
  app.config.globalProperties.__ = __
  app.config.warnHandler = () => {}
  app.mount(root)
  return { root, unmount: () => (app.unmount(), root.remove()) }
}

describe('Customize dialog: a block’s line and panel', () => {
  it('draws icon, name and Built-in on one handle line', async () => {
    const { root, unmount } = mount(BlockHead, {
      section: block('tasks', 'Tasks'),
      menu: [],
    })
    await nextTick()
    const line = root.querySelector('[data-section-handle]')
    expect(line.querySelector('.lucide-square-check')).not.toBeNull()
    expect(line.textContent).toContain('Tasks')
    expect(line.textContent).toContain('Built-in')
    expect(root.querySelector('.lucide-eye-off')).toBeNull()
    expect(root.querySelector('.opacity-60')).toBeNull()
    unmount()
  })

  it('draws a hidden block muted, with an eye-off mark', async () => {
    const { root, unmount } = mount(BlockHead, {
      section: block('other_deals', 'Other deals', true),
      menu: [],
    })
    await nextTick()
    expect(root.querySelector('.lucide-eye-off')).not.toBeNull()
    expect(root.querySelector('.opacity-60').textContent).toContain(
      'Other deals',
    )
    unmount()
  })

  it('offers only Visible, Always or Never; Never hides the block', async () => {
    const section = block('tasks', 'Tasks')
    const onChange = vi.fn()
    const { root, unmount } = mount(BlockProperties, {
      section,
      menu: [],
      onChange,
    })
    await nextTick()
    expect(root.textContent).toContain('Built-in block')
    expect(root.textContent).not.toContain('Label')
    expect(root.textContent).not.toContain('Remove')
    const never = [...root.querySelectorAll('button')].find(
      (button) => button.textContent.trim() === 'Never',
    )
    never.click()
    await nextTick()
    expect(onChange).toHaveBeenCalledWith('hidden', true, section)
    unmount()
  })
})

describe('Inbox panel: sections in the stored order', () => {
  it('draws blocks where the layout puts them and leaves hidden or empty ones out', async () => {
    const { getShownPanelSections } = await import('@/composables/inboxDetails')
    const org = fieldSection('org', ['organization'])
    const lost = fieldSection('lost_reason_section', ['lost_reason'])
    const blocks = {
      sla: () => null,
      contacts_section: () => ({ name: 'contacts_section' }),
      tasks: () => ({ name: 'tasks' }),
      other_deals: () => ({ name: 'other_deals' }),
    }
    const shown = getShownPanelSections(
      [
        block('sla', 'SLA'),
        block('tasks', 'Tasks'),
        org,
        lost,
        block('contacts_section', 'Contacts'),
        block('other_deals', 'Other deals', true),
      ],
      blocks,
      (section) => section !== lost && section,
    )
    expect(shown.map((section) => section.name)).toEqual([
      'tasks',
      'org',
      'contacts_section',
    ])
  })
})
