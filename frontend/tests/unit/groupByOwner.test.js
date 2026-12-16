import { createApp, h, nextTick } from 'vue'

// the options each Dropdown was last drawn with, and the buttons' labels
const dropdowns = []
const buttons = []
// Button is registered on the app, as main.js does
const Button = {
  props: ['label'],
  setup: (props) => () => (buttons.push(props.label), null),
}
vi.mock('frappe-ui', () => ({
  Tooltip: { render: () => null },
  KeyboardShortcut: { render: () => null },
  Dropdown: {
    props: ['options'],
    setup:
      (props, { slots }) =>
      () => (dropdowns.push(props.options), slots.default?.()),
  },
  Skeleton: { render: () => null },
  createResource: () => ({ data: null, reload: () => {} }),
  call: () => Promise.resolve(),
  toast: { error: () => {} },
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: () => {} }) }))
vi.mock('@/composables/dataImportDialog', () => ({ openDataImport: vi.fn() }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ isManager: () => false }),
}))
vi.mock('@/components/Kanban/KanbanSettings.vue', () => ({
  default: { render: () => null },
}))
vi.mock('@/utils/dialogs', () => ({ createDialog: () => {} }))
vi.mock('@/composables/genericKanbanView', () => ({
  useGenericKanbanActions: () => ({ setSettings: () => {} }),
}))

const { default: GenericListControls } = await import(
  '@/components/ListViews/GenericListControls.vue'
)

const fields = [
  { fieldname: 'status', label: 'Status', fieldtype: 'Select' },
  { fieldname: 'notes', label: 'Notes', fieldtype: 'Data' },
]

let app = null
afterEach(() => {
  app?.unmount()
  document.body.innerHTML = ''
})

async function draw(viewType, settings) {
  dropdowns.length = 0
  buttons.length = 0
  const view = {
    doctype: 'CRM Lead',
    conditions: { value: [] },
    sort: { value: [] },
    settings,
    data: { value: null },
    setSplitField: vi.fn(),
  }
  const root = document.createElement('div')
  document.body.appendChild(root)
  app = createApp({
    render: () =>
      h(GenericListControls, { view, viewType, fields, permissions: {} }),
  })
  app.component('Button', Button)
  app.config.globalProperties.__ = __
  app.config.warnHandler = () => {}
  app.mount(root)
  await nextTick()
  return view
}

// the field menu is the Dropdown whose options are fields
const splitMenu = () =>
  dropdowns.find((options) => options.some((o) => o.label === 'Status'))

describe('a Group By view grouped by owner (#4121)', () => {
  it('names Owner on its field button and offers it in the menu', async () => {
    const view = await draw('group_by', { groupByField: 'owner' })
    expect(buttons).toContain('Group by: Owner')
    const labels = splitMenu().map((option) => option.label)
    expect(labels).toEqual(['Status', 'Owner', 'Modified By'])
    splitMenu()[2].onClick()
    expect(view.setSplitField).toHaveBeenCalledWith('modified_by')
  })

  it('leaves Owner out of the Kanban column fields', async () => {
    await draw('kanban', { columnField: 'status' })
    expect(buttons).toContain('Columns by: Status')
    expect(splitMenu().map((option) => option.label)).toEqual(['Status'])
  })
})
