import { createApp, h, nextTick, ref } from 'vue'

// the options the More menu was last drawn with
const dropdowns = []
vi.mock('frappe-ui', () => ({
  Tooltip: { render: () => null },
  KeyboardShortcut: { render: () => null },
  Dropdown: {
    props: ['options'],
    setup: (props) => () => (dropdowns.push(props.options), null),
  },
  Skeleton: { render: () => null },
  createResource: () => ({ data: null, reload: () => {} }),
  call: () => Promise.resolve(),
  toast: { error: () => {} },
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: () => {} }) }))
// Import opens the import dialog over the list
const openDataImport = vi.hoisted(() => vi.fn())
vi.mock('@/composables/dataImportDialog', () => ({ openDataImport }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ isManager: () => false }),
}))
vi.mock('@/components/Kanban/KanbanSettings.vue', () => ({
  default: { render: () => null },
}))
// Save as default for everyone asks in a dialog
vi.mock('@/utils/dialogs', () => ({ createDialog: () => {} }))
vi.mock('@/composables/genericKanbanView', () => ({
  useGenericKanbanActions: () => ({ setSettings: () => {} }),
}))

const { default: GenericListControls } = await import(
  '@/components/ListViews/GenericListControls.vue'
)

const view = {
  doctype: 'Contact',
  conditions: { value: [] },
  sort: { value: [] },
  settings: {},
  data: { value: null },
}

let app = null
let root = null
afterEach(() => {
  app?.unmount()
  document.body.innerHTML = ''
})

async function draw(viewType) {
  dropdowns.length = 0
  const controls = ref(null)
  root = document.createElement('div')
  document.body.appendChild(root)
  app = createApp({
    render: () =>
      h(GenericListControls, {
        ref: controls,
        view,
        viewType,
        permissions: { export: true },
      }),
  })
  app.config.globalProperties.__ = __
  app.config.warnHandler = () => {}
  app.mount(root)
  await nextTick()
  return { controls, menu: dropdowns.at(-1) }
}

const labels = (groups) =>
  groups.flatMap((group) => group.options.map((option) => option.label))

// a More menu at x 900 with a Sort row at y 93, the Sort row focused as when picked
function focusMenuRow() {
  const menu = document.createElement('div')
  menu.setAttribute('role', 'menu')
  menu.getBoundingClientRect = () => ({ left: 900 })
  const row = document.createElement('div')
  row.setAttribute('role', 'menuitem')
  row.tabIndex = 0
  row.getBoundingClientRect = () => ({ top: 93 })
  menu.appendChild(row)
  document.body.appendChild(menu)
  row.focus()
}

describe('Sort and Columns in the generic list More menu', () => {
  it('lead the menu of a list', async () => {
    const { menu } = await draw('list')
    expect(labels([menu[0]])).toEqual(['Sort', 'Columns'])
  })

  it('offer Kanban settings in place of Columns on a kanban', async () => {
    const { menu } = await draw('kanban')
    expect(labels([menu[0]])).toEqual(['Sort', 'Kanban settings'])
  })

  it('keep the menu open when picked', async () => {
    const { menu } = await draw('list')
    const event = { preventDefault: vi.fn() }
    menu[0].options[0].onClick(event)
    expect(event.preventDefault).toHaveBeenCalled()
  })

  it('open the panel beside the picked row', async () => {
    const { menu } = await draw('list')
    focusMenuRow()
    menu[0].options[0].onClick({ preventDefault: () => {} })
    await nextTick()
    const hidden = root.querySelector('[aria-hidden="true"].fixed')
    // the popover's top meets the row's top, 4px left of the menu
    expect(hidden.style.top).toBe('61px')
    expect(hidden.style.right).toBe(`${window.innerWidth - 900 + 4}px`)
  })

  it('are left out of the options the palette lists', async () => {
    const { controls } = await draw('list')
    const palette = controls.value.moreOptions.map((option) => option.label)
    expect(palette).not.toContain('Sort')
    expect(palette).not.toContain('Columns')
    expect(palette).toContain('Export')
  })
})
