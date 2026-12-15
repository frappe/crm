// The list page's right-click menus: the page's (L-1, built from the toolbar's
// More), the view crumb's (L-2) and a Kanban column header's (L-6).
import {
  getKanbanColumnGroups,
  getListPageGroups,
  getViewCrumbGroups,
  hasOwnMenu,
} from '@/components/ContextMenu/listMenu'
import { menuOptions } from '@/components/ContextMenu/actionMenu'
import { createApp, h, nextTick, ref } from 'vue'

const host = vi.hoisted(() => ({ manager: false, afterClose: [] }))

vi.mock('frappe-ui', () => ({
  Tooltip: { render: () => null },
  KeyboardShortcut: { render: () => null },
  Dropdown: { render: () => null },
  Skeleton: { render: () => null },
  createResource: () => ({ data: null, reload: () => {} }),
  call: vi.fn(() => Promise.resolve()),
  toast: { error: () => {} },
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: () => {} }) }))
vi.mock('@/composables/dataImportDialog', () => ({ openDataImport: vi.fn() }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ isManager: () => host.manager, isAdmin: () => false }),
}))
vi.mock('@/components/Kanban/KanbanSettings.vue', () => ({
  default: { render: () => null },
}))
vi.mock('@/utils/dialogs', () => ({ createDialog: () => {} }))
vi.mock('@/composables/genericKanbanView', () => ({
  useGenericKanbanActions: () => ({ setSettings: () => {} }),
}))
// what an item opens waits for the menu to close
vi.mock('@/components/GenericRecord/customize/menuFocus', () => ({
  afterMenuCloses: (callback) => host.afterClose.push(callback),
}))

const { default: GenericListControls } = await import(
  '@/components/ListViews/GenericListControls.vue'
)

const view = {
  doctype: 'CRM Deal',
  conditions: { value: [] },
  sort: { value: [] },
  settings: {},
  data: { value: null },
}

const create = { label: 'Create', icon: 'lucide-plus', shortcut: 'C' }

let app = null
afterEach(() => {
  app?.unmount()
  document.body.innerHTML = ''
  host.manager = false
  host.afterClose.length = 0
})

async function toolbarOptions(viewType, permissions) {
  const controls = ref(null)
  const root = document.createElement('div')
  document.body.appendChild(root)
  app = createApp({
    render: () =>
      h(GenericListControls, { ref: controls, view, viewType, permissions }),
  })
  app.config.globalProperties.__ = __
  app.config.warnHandler = () => {}
  app.mount(root)
  await nextTick()
  return controls.value.menuOptions
}

const labels = (groups) => groups.map((g) => g.items.map((i) => i.label))

describe('the list page menu (L-1)', () => {
  it("is Create, Filter and More's items for a manager on a list", async () => {
    host.manager = true
    const options = await toolbarOptions('list', { export: 1, import: 1 })
    const groups = getListPageGroups({ create, toolbarOptions: options })
    expect(labels(groups)).toEqual([
      ['Create'],
      ['Filter', 'Sort', 'Columns'],
      ['Customize Quick Filter', 'Save as default for everyone'],
      ['Breakdown', 'Export', 'Import'],
    ])
    expect(groups[0].items[0].shortcut).toBe('C')
    expect(groups[1].items[0].shortcut).toBe('F')
  })

  it('leaves out the managers group, Export and Import by permission', async () => {
    const options = await toolbarOptions('list', {})
    const groups = getListPageGroups({ create: null, toolbarOptions: options })
    expect(labels(groups)).toEqual([
      ['Filter', 'Sort', 'Columns'],
      ['Breakdown'],
    ])
  })

  it('reads Kanban settings on a kanban, with no Export or Save as default', async () => {
    host.manager = true
    const options = await toolbarOptions('kanban', { export: 1, import: 1 })
    expect(
      labels(getListPageGroups({ create, toolbarOptions: options })),
    ).toEqual([
      ['Create'],
      ['Filter', 'Sort', 'Kanban settings'],
      ['Customize Quick Filter'],
      ['Import'],
    ])
  })

  it('has Columns but no Breakdown on a Group by view; Sort alone on Cards', async () => {
    const groupBy = await toolbarOptions('group_by', { export: 1 })
    expect(labels(getListPageGroups({ toolbarOptions: groupBy }))).toEqual([
      ['Filter', 'Sort', 'Columns'],
      ['Export'],
    ])
    app.unmount()
    const cards = await toolbarOptions('cards', {})
    expect(labels(getListPageGroups({ toolbarOptions: cards }))).toEqual([
      ['Filter', 'Sort'],
    ])
  })

  it('opens Filter and Sort once the menu has closed', async () => {
    const options = await toolbarOptions('list', {})
    const [filter, sort] = getListPageGroups({ toolbarOptions: options })[0]
      .items
    filter.onClick()
    sort.onClick()
    expect(host.afterClose).toHaveLength(2)
  })

  it('offers the list script switches, as More does', async () => {
    const onClick = vi.fn()
    const switchOptions = [
      { label: 'Mine', switch: true, switchValue: true, onClick },
    ]
    const root = document.createElement('div')
    document.body.appendChild(root)
    const controls = ref(null)
    app = createApp({
      render: () =>
        h(GenericListControls, {
          ref: controls,
          view,
          viewType: 'list',
          switchOptions,
        }),
    })
    app.config.globalProperties.__ = __
    app.config.warnHandler = () => {}
    app.mount(root)
    await nextTick()
    const [mine] = getListPageGroups({
      toolbarOptions: controls.value.menuOptions,
    })[0].items
    expect(mine).toMatchObject({
      label: 'Mine',
      switch: true,
      switchValue: true,
    })
    mine.onClick(false)
    expect(onClick).toHaveBeenCalledWith(false)
    // the menu draws it as a switch row
    const [option] = menuOptions([{ items: [mine] }])[0].options
    expect(option).toMatchObject({ switch: true, switchValue: true })
  })
})

describe('the view crumb menu (L-2)', () => {
  const viewControls = (selected, actions) => ({
    viewsDropdownOptions: [
      { options: [{ name: 'list', label: 'List', selected: false }] },
      { options: [{ name: 7, label: 'Mine', selected }] },
    ],
    viewActions: vi.fn(() => actions),
  })

  it("lists the open view's ⋯ items, Delete red", () => {
    const controls = viewControls(true, [
      { options: [{ label: 'Duplicate', icon: 'copy', onClick: () => {} }] },
      {
        options: [
          { label: 'Delete', icon: 'lucide-trash-2', onClick: () => {} },
        ],
      },
    ])
    const groups = getViewCrumbGroups(controls)
    expect(controls.viewActions).toHaveBeenCalledWith(
      expect.objectContaining({ name: 7 }),
      expect.any(Function),
    )
    expect(labels(groups)).toEqual([['Duplicate'], ['Delete']])
    expect(groups[1].items[0].theme).toBe('red')
  })

  it('is empty when the open view is not in the menu', () => {
    expect(getViewCrumbGroups(viewControls(false, []))).toEqual([])
  })
})

describe('a Kanban column header menu (L-6)', () => {
  it("is the column's New, then its ⋯ Delete in red", () => {
    const onNew = vi.fn()
    const remove = vi.fn()
    const groups = getKanbanColumnGroups({
      newLabel: 'New Deal',
      onNew,
      actions: [
        {
          group: 'Options',
          hideLabel: true,
          options: [
            { label: 'Delete', icon: 'lucide-trash-2', onClick: remove },
          ],
        },
      ],
    })
    expect(labels(groups)).toEqual([['New Deal'], ['Delete']])
    expect(groups[1].items[0].theme).toBe('red')
    groups[0].items[0].onClick()
    groups[1].items[0].onClick()
    expect(onNew).toHaveBeenCalled()
    expect(remove).toHaveBeenCalled()
  })
})

describe('where the page menu does not open', () => {
  function target(html) {
    document.body.innerHTML = html
    return document.querySelector('[data-target]')
  }

  it('leaves the bulk bar and controls with their own menu to the browser', () => {
    const bulkBar = target(
      '<div role="toolbar"><span>2 selected</span><button data-target>Edit</button></div>',
    )
    expect(hasOwnMenu(bulkBar)).toBe(true)
    expect(
      hasOwnMenu(target('<button aria-haspopup="menu" data-target>⋯</button>')),
    ).toBe(true)
    expect(hasOwnMenu(target('<input role="combobox" data-target />'))).toBe(
      true,
    )
  })

  it('opens on empty space and on buttons with no menu of their own, such as Filter', () => {
    expect(hasOwnMenu(target('<div><span data-target></span></div>'))).toBe(
      false,
    )
    expect(
      hasOwnMenu(
        target('<button aria-haspopup="dialog" data-target>Filter</button>'),
      ),
    ).toBe(false)
  })
})
