import { createApp, h, nextTick } from 'vue'

// the options each ⋯ menu was last drawn with
const sheets = []
const dropdowns = []
vi.mock('@/components/DropdownSheet.vue', () => ({
  default: {
    props: ['options', 'title'],
    setup: (props) => () => (sheets.push(props.options), null),
  },
}))
vi.mock('@/components/LayoutHeader.vue', () => ({
  default: {
    setup:
      (_, { slots }) =>
      () =>
        h('div', [slots['left-header']?.(), slots['right-header']?.()]),
  },
}))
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

const { default: PhoneListHeader } = await import(
  '@/components/ListViews/phone/PhoneListHeader.vue'
)
const { default: GenericListControls } = await import(
  '@/components/ListViews/GenericListControls.vue'
)

// mounted until the test ends, so a picked option can still emit
let app = null
afterEach(() => app?.unmount())

async function draw(component, props) {
  sheets.length = 0
  dropdowns.length = 0
  app = createApp({ render: () => h(component, props) })
  app.config.globalProperties.__ = __
  app.config.warnHandler = () => {}
  app.mount(document.createElement('div'))
  await nextTick()
}

const labels = (groups) =>
  groups.flatMap((group) => group.options.map((option) => option.label))

describe('Breakdown in the phone list ⋯ sheet', () => {
  const props = {
    doctype: 'Contact',
    label: 'Contacts',
    route: '/contacts',
    permissions: { export: true },
  }

  it('is offered on a list and opens the dialog', async () => {
    const onBreakdown = vi.fn()
    await draw(PhoneListHeader, { ...props, viewType: 'list', onBreakdown })
    const options = sheets.at(-1)
    expect(labels(options)).toEqual(['Select', 'Breakdown', 'Export'])
    options[0].options.find((o) => o.label === 'Breakdown').onClick()
    expect(onBreakdown).toHaveBeenCalled()
  })

  it('is left out of a kanban view', async () => {
    const permissions = { export: true, import: true }
    await draw(PhoneListHeader, { ...props, permissions, viewType: 'kanban' })
    expect(labels(sheets.at(-1))).toEqual(['Import'])
  })

  it('Import opens the import dialog for the list', async () => {
    const permissions = { import: true }
    await draw(PhoneListHeader, { ...props, permissions, viewType: 'kanban' })
    sheets
      .at(-1)[0]
      .options.find((o) => o.label === 'Import')
      .onClick()
    expect(openDataImport).toHaveBeenCalledWith('Contact')
  })
})

describe('Breakdown in the generic list More menu', () => {
  const view = {
    doctype: 'Contact',
    conditions: { value: [] },
    sort: { value: [] },
    settings: {},
    data: { value: null },
  }

  it('comes first among the data options of a list', async () => {
    const onBreakdown = vi.fn()
    await draw(GenericListControls, {
      view,
      viewType: 'list',
      permissions: { export: true },
      onBreakdown,
    })
    const data = dropdowns.at(-1).find((group) => group.group === 'data')
    expect(labels([data])).toEqual(['Breakdown', 'Export'])
    data.options[0].onClick()
    expect(onBreakdown).toHaveBeenCalled()
  })

  it('is left out of a group by view', async () => {
    await draw(GenericListControls, {
      view,
      viewType: 'group_by',
      permissions: { export: true },
    })
    expect(labels(dropdowns.at(-1) || [])).not.toContain('Breakdown')
  })
})
