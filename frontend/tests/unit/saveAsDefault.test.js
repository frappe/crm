import { createApp, h, nextTick } from 'vue'

const dropdowns = []
const calls = []
const dialogs = []
let manager = true
vi.mock('frappe-ui', () => ({
  Tooltip: { render: () => null },
  KeyboardShortcut: { render: () => null },
  Dropdown: {
    props: ['options'],
    setup: (props) => () => (dropdowns.push(props.options), null),
  },
  createResource: () => ({ data: null, reload: () => {} }),
  call: (method, args) => (calls.push({ method, args }), Promise.resolve()),
  toast: { error: () => {}, success: () => {} },
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: () => {} }) }))
// Import opens the import dialog over the list
const openDataImport = vi.hoisted(() => vi.fn())
vi.mock('@/composables/dataImportDialog', () => ({ openDataImport }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ isManager: () => manager, isAdmin: () => false }),
}))
vi.mock('@/utils/dialogs', () => ({
  createDialog: (options) => dialogs.push(options),
}))
vi.mock('@/components/Kanban/KanbanSettings.vue', () => ({
  default: { render: () => null },
}))
vi.mock('@/composables/genericKanbanView', () => ({
  useGenericKanbanActions: () => ({ setSettings: () => {} }),
}))

const { default: GenericListControls } = await import(
  '@/components/ListViews/GenericListControls.vue'
)

const columns = [
  { key: 'lead_name', label: 'Full Name', type: 'Data', width: '200px' },
  { key: 'status', label: 'Status', type: 'Select' },
]

let app = null
afterEach(() => app?.unmount())

async function draw(viewType = 'list') {
  dropdowns.length = 0
  calls.length = 0
  dialogs.length = 0
  const view = {
    doctype: 'CRM Lead',
    conditions: { value: [] },
    sort: { value: [] },
    settings: { columns },
  }
  app = createApp({ render: () => h(GenericListControls, { view, viewType }) })
  app.config.globalProperties.__ = __
  app.config.warnHandler = () => {}
  app.mount(document.createElement('div'))
  await nextTick()
  return dropdowns.at(-1).flatMap((group) => group.options)
}

const saveItem = (options) =>
  options.find((option) => option.label === 'Save as default for everyone')

describe('Save as default for everyone', () => {
  it('is offered to a manager on a list and a Group by view', async () => {
    manager = true
    expect(saveItem(await draw('list'))).toBeTruthy()
    expect(saveItem(await draw('group_by'))).toBeTruthy()
    expect(saveItem(await draw('kanban'))).toBeFalsy()
  })

  it('is not offered to a sales user', async () => {
    manager = false
    expect(saveItem(await draw('list'))).toBeFalsy()
    manager = true
  })

  it('asks first, naming who sees it, then saves the columns only', async () => {
    saveItem(await draw('list')).onClick()
    expect(calls).toEqual([])
    expect(dialogs[0].message).toContain('will see these 2 columns')

    dialogs[0].actions[0].onClick({ close: () => {} })
    expect(calls).toEqual([
      {
        method: 'crm.api.lists.set_default_columns',
        args: { doctype: 'CRM Lead', view_type: 'list', columns },
      },
    ])
  })
})
