// A list page's empty state menu (L-5) has its buttons' actions; a Kanban
// card's (L-7) is a list row's menu for its record.
import { getRowContextMenu } from '@/utils/rowContextMenu'
import { createApp, h, nextTick } from 'vue'

const host = vi.hoisted(() => ({ menus: [], kanban: null, imports: [] }))

vi.mock('frappe-ui', async (importOriginal) => ({
  ...(await importOriginal()),
  Button: { props: ['label'], render: () => null },
}))
vi.mock('@/components/ContextMenu/ActionContextMenu.vue', async () => {
  const { defineComponent } = await import('vue')
  return {
    default: defineComponent({
      props: ['groups'],
      setup(props, { slots }) {
        host.menus.push(props)
        return () => slots.default?.()
      },
    }),
  }
})
vi.mock('@/composables/dataImportDialog', () => ({
  openDataImport: (doctype) => host.imports.push(doctype),
}))
vi.mock('@/components/Icon.vue', () => ({ default: { render: () => null } }))
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal()),
  useRouter: () => ({
    push: vi.fn(),
    resolve: (route) => ({ href: `/crm${route.path}` }),
  }),
}))
vi.mock('@/components/Kanban/KanbanView.vue', async () => {
  const { defineComponent } = await import('vue')
  return {
    default: defineComponent({
      props: ['options', 'modelValue'],
      setup(props) {
        host.kanban = props
        return () => null
      },
    }),
  }
})
vi.mock('@/components/ListBulkActions.vue', async () => {
  const { defineComponent } = await import('vue')
  return {
    default: defineComponent({
      props: ['options'],
      setup(props, { expose }) {
        expose({
          bulkActions: () =>
            [
              !props.options.hideEdit && { key: 'edit', label: 'Edit' },
              props.options.showExport && { key: 'export', label: 'Export' },
              !props.options.hideDelete && { key: 'delete', label: 'Delete' },
            ].filter(Boolean),
        })
        return () => null
      },
    }),
  }
})
vi.mock('@/components/Kanban/KanbanCardFoot.vue', () => ({ default: {} }))
vi.mock('@/components/Kanban/KanbanCardMenu.vue', () => ({ default: {} }))
vi.mock('@/components/ListViews/GenericCell.vue', () => ({ default: {} }))
vi.mock('@/components/ListViews/ScriptCell.vue', () => ({ default: {} }))
vi.mock('@/composables/genericKanbanView', () => ({
  useGenericKanbanActions: () => ({}),
}))
vi.mock('@/composables/listRecordRoute', () => ({
  useRecordRoute: () => (doctype, name) => ({ path: `/deals/${name}` }),
}))
vi.mock('@/data/listScript', () => ({ useKanbanScript: () => ({}) }))

const { default: EmptyState } = await import(
  '@/components/ListViews/EmptyState.vue'
)
const { default: GenericKanbanView } = await import(
  '@/components/Kanban/GenericKanbanView.vue'
)

let app = null
afterEach(() => {
  app?.unmount()
  host.menus.length = 0
  host.imports.length = 0
})

function mount(component, props) {
  app = createApp({ render: () => h(component, props) })
  app.config.warnHandler = () => {}
  app.mount(document.createElement('div'))
  return nextTick()
}

const labels = (groups) => groups.map((g) => g.items.map((i) => i.label))

describe('the empty state menu (L-5)', () => {
  it('offers Create and Import with their gates', async () => {
    const onCreate = vi.fn()
    await mount(EmptyState, {
      name: 'Deals',
      onCreate,
      importDoctype: 'CRM Deal',
      createShortcut: { key: 'c' },
      menu: true,
    })
    const [groups] = host.menus.map((menu) => menu.groups)
    expect(labels(groups)).toEqual([['Create', 'Import']])
    expect(groups[0].items[0].shortcut).toBe('C')
    groups[0].items[0].onClick()
    groups[0].items[1].onClick()
    expect(onCreate).toHaveBeenCalled()
    expect(host.imports).toEqual(['CRM Deal'])
  })

  it('offers Clear filters on a filtered empty list', async () => {
    const clear = vi.fn()
    await mount(EmptyState, {
      actions: [{ label: 'Clear filters', icon: 'lucide-x', onClick: clear }],
      menu: true,
    })
    const groups = host.menus.at(-1).groups
    expect(labels(groups)).toEqual([['Clear filters']])
    groups[0].items[0].onClick()
    expect(clear).toHaveBeenCalled()
  })

  it('has no menu unless asked, as in a record tab', async () => {
    await mount(EmptyState, { name: 'Notes', onCreate: () => {} })
    expect(host.menus).toEqual([])
  })
})

describe('a Kanban card menu (L-7)', () => {
  const view = (permissions) => ({
    doctype: 'CRM Deal',
    settings: { columnField: 'status' },
    data: { value: { permissions } },
    listModel: { data: null },
    kanban: { value: null },
  })
  const record = { name: 'D-1', title: 'Acme' }
  const rowActions = [{ label: 'Call', onClick: () => {} }]

  it("equals a list row's menu for its record, with no Export", async () => {
    await mount(GenericKanbanView, {
      view: view({ write: 1, delete: 1, export: 1 }),
      rowActions,
    })
    const menu = host.kanban.options.getCardMenu(record)
    const row = getRowContextMenu({
      rowOptions: [{ label: 'Call' }],
      bulk: {
        buttons: [{ label: 'Edit' }],
        menu: [],
        trash: { label: 'Delete' },
      },
    })
    const optionLabels = (groups) =>
      groups.map((g) => g.options.map((o) => o.label))
    expect(optionLabels(menu)).toEqual(optionLabels(row))
    expect(optionLabels(menu)).toEqual([
      ['Open', 'Open in new tab', 'Copy link'],
      ['Call'],
      ['Edit'],
      ['Delete'],
    ])
    expect(menu.at(-1).options[0].theme).toBe('red')
  })

  it('leaves out Edit and Delete without the permissions', async () => {
    await mount(GenericKanbanView, { view: view({}) })
    const menu = host.kanban.options.getCardMenu(record)
    expect(menu.map((g) => g.options.map((o) => o.label))).toEqual([
      ['Open', 'Open in new tab', 'Copy link'],
    ])
  })

  it("names the column's + as New {noun}", async () => {
    await mount(GenericKanbanView, { view: view({}) })
    expect(host.kanban.options.newLabel).toBe('New Deal')
  })
})
