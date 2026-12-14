// A record dialog's right-click (D-1) and a timeline task, note or call row's
// (R-9): both come from the dialog's own actions (useRecordActions), so a row
// and its dialog never differ.
import { createApp, h, nextTick, reactive, ref } from 'vue'

const host = vi.hoisted(() => ({
  isManager: false,
  canDelete: true,
  loadError: null,
}))

vi.mock('frappe-ui', () => ({ toast: { success: vi.fn() } }))
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn(), resolve: () => ({ href: '/x' }) }),
}))
vi.mock('@/composables/phone', () => ({ isPhone: { value: false } }))
vi.mock('@/composables/settings', () => ({ isMobileView: { value: false } }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ isManager: () => host.isManager }),
}))
vi.mock('@/utils/dialogs', () => ({ createDialog: vi.fn() }))
vi.mock('@/data/document', () => ({
  deleteDocument: vi.fn(),
  useDocument: (doctype, name) => getRecord(name),
}))

const { useRecordActions } = await import('@/composables/recordActions')
const { fromMenuOptions } = await import('@/components/ContextMenu/recordMenu')
const { default: RecordActionsLoader } = await import(
  '@/components/Modals/RecordActionsLoader'
)

const remind = vi.fn()

function getRecord(name) {
  return {
    error: ref(host.loadError),
    document: reactive({
      doc: host.loadError ? null : { name },
      scriptsLoaded: true,
      actions: [
        { name: 'Redirect Action', label: 'Open Deal', onClick: vi.fn() },
      ],
      quickActions: [{ label: 'Send reminder', run: remind }],
    }),
    permissions: reactive({
      loading: false,
      data: { permissions: { delete: host.canDelete ? 1 : 0 } },
    }),
  }
}

const labels = (groups) =>
  groups.map((group) => group.items.map((i) => i.label))

// the dialog's ⋯ on a computer, as DoctypeModal asks for it
function dialogMenu(name = '7') {
  const { document, permissions } = getRecord(name)
  const actions = useRecordActions({
    doctype: 'CRM Task',
    name,
    title: 'Task',
    document,
    permissions,
    hasFullPage: true,
    first: [{ label: 'Edit Task', onClick: vi.fn() }],
  })
  return fromMenuOptions(actions.value.menu)
}

let app, root

async function rowMenu(name = '7', onFailed = () => {}) {
  let options = null
  root = document.createElement('div')
  document.body.append(root)
  app = createApp({
    render: () =>
      h(RecordActionsLoader, {
        doctype: 'CRM Task',
        name,
        first: [{ label: 'Open', onClick: vi.fn() }],
        onUpdate: (menu) => (options = menu),
        onFailed,
      }),
  })
  app.config.globalProperties.__ = (text) => text
  app.mount(root)
  await nextTick()
  return options && fromMenuOptions(options)
}

afterEach(() => {
  app?.unmount()
  root?.remove()
  host.isManager = false
  host.canDelete = true
  host.loadError = null
})

describe('a record dialog (D-1)', () => {
  it("is the dialog's ⋯: Edit, script items · Copy link, Open full page · Delete ⌘⌫", () => {
    const groups = dialogMenu()
    // Open Deal is a header button: on a computer it sits in the footer
    expect(labels(groups)).toEqual([
      ['Edit Task'],
      ['Send reminder'],
      ['Copy link', 'Open full page'],
      ['Delete'],
    ])
    const remove = groups.at(-1).items[0]
    expect(remove.theme).toBe('red')
    expect(remove.shortcut).toBe('Mod+⌫')
  })

  it('adds Edit fields for a manager, and leaves Delete out without the right', () => {
    host.isManager = true
    host.canDelete = false
    expect(labels(dialogMenu()).slice(2)).toEqual([
      ['Copy link', 'Edit fields', 'Open full page'],
    ])
  })

  it('runs the script item it shows', () => {
    dialogMenu()[1].items[0].onClick()
    expect(remind).toHaveBeenCalled()
  })
})

describe('a timeline task, note or call row (R-9)', () => {
  it("is Open, then the dialog's items: header buttons join them, a row has no footer", async () => {
    expect(labels(await rowMenu())).toEqual([
      ['Open', 'Open Deal'],
      ['Send reminder'],
      ['Copy link', 'Open full page'],
      ['Delete'],
    ])
  })

  it('has every dialog item but Edit, with the same gates', async () => {
    host.isManager = true
    host.canDelete = false
    const row = (await rowMenu()).flatMap((group) => group.items)
    const dialog = dialogMenu().flatMap((group) => group.items)
    const rowLabels = row.map((item) => item.label)
    for (const item of dialog.filter((i) => i.label !== 'Edit Task'))
      expect(rowLabels).toContain(item.label)
    expect(rowLabels).not.toContain('Delete')
    expect(rowLabels).toContain('Edit fields')
  })

  it('says so when its record does not load, so the row keeps Open', async () => {
    host.loadError = 'PermissionError'
    const failed = vi.fn()
    expect(await rowMenu('7', failed)).toBeNull()
    expect(failed).toHaveBeenCalled()
  })
})
