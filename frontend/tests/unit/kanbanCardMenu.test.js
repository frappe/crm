// A kanban card's ⋯ (KanbanCardMenu): the record dialog's actions
// (useRecordActions), loaded when the ⋯ is first hovered.
import { createApp, h, nextTick, reactive } from 'vue'

const host = vi.hoisted(() => ({ menus: [], loads: [] }))

vi.mock('@/components/DropdownSheet.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      props: { options: Array, title: String },
      setup(props, { slots }) {
        host.menus.push(props)
        return () => h('div', slots.default?.())
      },
    }),
  }
})
vi.mock('frappe-ui', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    toast: { success: vi.fn() },
    Button: defineComponent({
      setup:
        (_, { attrs }) =>
        () =>
          h('button', attrs),
    }),
  }
})
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn(), resolve: () => ({ href: '/x' }) }),
}))
vi.mock('@/composables/phone', () => ({ isPhone: { value: false } }))
vi.mock('@/composables/settings', () => ({ isMobileView: { value: false } }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ isManager: () => false }),
}))
vi.mock('@/utils/dialogs', () => ({ createDialog: vi.fn() }))
vi.mock('@/data/document', () => ({
  deleteDocument: vi.fn(),
  useDocument: (doctype, name) => {
    host.loads.push([doctype, name])
    return {
      document: reactive({
        doc: { name },
        scriptsLoaded: true,
        actions: [
          { name: 'Redirect Action', label: 'Open Deal', onClick: vi.fn() },
        ],
      }),
      permissions: reactive({
        loading: false,
        data: { permissions: { delete: 1 } },
      }),
    }
  },
}))

const { createDialog } = await import('@/utils/dialogs')
const { deleteDocument } = await import('@/data/document')
const { default: KanbanCardMenu } = await import(
  '@/components/Kanban/KanbanCardMenu.vue'
)

const labels = (options) =>
  options.map((group) => group.options.map((o) => o.label))

let app, root

function mount(props) {
  root = document.createElement('div')
  document.body.append(root)
  app = createApp({ render: () => h(KanbanCardMenu, props) })
  app.config.globalProperties.__ = (text) => text
  app.mount(root)
}

afterEach(() => {
  app?.unmount()
  root?.remove()
  host.menus.length = 0
  host.loads.length = 0
})

describe('kanban card ⋯', () => {
  it("loads its record only on hover, then shows the dialog's actions", async () => {
    const move = { group: 'Move to', options: [{ label: 'Todo' }] }
    mount({ doctype: 'CRM Task', name: '12', groups: [move] })
    const menu = host.menus[0]
    expect(host.loads).toEqual([])
    expect(labels(menu.options)).toEqual([['Loading…'], ['Todo']])

    root.querySelector('button').dispatchEvent(new Event('pointerenter'))
    await nextTick()
    await nextTick()
    expect(host.loads).toEqual([['CRM Task', '12']])
    // the header's Open Deal goes in ⋯: a card has no footer
    expect(labels(menu.options)).toEqual([
      ['Open Deal'],
      ['Copy link', 'Open full page'],
      ['Delete'],
      ['Todo'],
    ])
  })

  it('deletes by the shared delete path, its confirm with a Back of its own', async () => {
    mount({ doctype: 'CRM Task', name: '12' })
    root.querySelector('button').dispatchEvent(new Event('pointerenter'))
    await nextTick()
    await nextTick()
    const options = host.menus[0].options.flatMap((group) => group.options)
    options.find((option) => option.label === 'Delete').onClick()
    const confirm = createDialog.mock.calls.at(-1)[0]
    // no dialog closes by Back under a card, so the confirm keeps its entry
    expect(confirm.closeOnBack).toBe(true)
    const close = vi.fn()
    await confirm.actions[1].onClick({ close })
    expect(deleteDocument).toHaveBeenCalledWith('CRM Task', '12')
    expect(close).toHaveBeenCalled()
  })
})
