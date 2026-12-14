// A record dialog's right-click (D-1) and a timeline task, note or call row's
// (R-9): both come from the dialog's own actions (useRecordActions), so a row
// and its dialog never differ.
import { computed, createApp, h, nextTick, reactive, ref } from 'vue'

const host = vi.hoisted(() => ({
  isManager: false,
  canDelete: true,
  loadError: null,
  loads: [],
  menus: [],
  forget: vi.fn(),
}))

vi.mock('frappe-ui', () => ({ toast: { success: vi.fn() } }))
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn(), resolve: () => ({ href: '/x' }) }),
}))
vi.mock('@/composables/phone', async () => {
  const { ref } = await import('vue')
  return { isPhone: ref(false) }
})
vi.mock('@/composables/settings', () => ({ isMobileView: { value: false } }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ isManager: () => host.isManager }),
}))
vi.mock('@/utils/dialogs', () => ({ createDialog: vi.fn() }))
vi.mock('@/data/document', () => ({
  deleteDocument: vi.fn(),
  forgetDocument: host.forget,
  useDocument: (doctype, name, options) => {
    host.loads.push([doctype, name, options])
    return getRecord(name)
  },
}))
// the menu as a plain box that keeps its groups
vi.mock('@/components/ContextMenu/ActionContextMenu.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      props: { groups: Array },
      setup(props, { slots }) {
        host.menus.push(props)
        return () => h('div', slots.default?.())
      },
    }),
  }
})

const { useRecordActions } = await import('@/composables/recordActions')
const { fromMenuOptions } = await import('@/components/ContextMenu/recordMenu')
const { default: RecordActionsLoader } = await import(
  '@/components/Modals/RecordActionsLoader'
)
const { default: RecordRowMenu } = await import(
  '@/components/GenericRecord/timeline/RecordRowMenu.vue'
)
const { opensRecord } = await import('@/utils/recordDialogActions')

const remind = vi.fn()

function getRecord(name) {
  return {
    error: ref(host.loadError),
    document: reactive({
      doc: host.loadError
        ? null
        : { name, reference_doctype: 'CRM Deal', reference_docname: 'D-1' },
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

// a row on the timeline of `page` ({ doctype, name }), as RecordTimeline draws it
async function mountRow(page = { doctype: 'CRM Deal', name: 'D-2' }) {
  root = document.createElement('div')
  document.body.append(root)
  app = createApp({
    render: () =>
      h(
        RecordRowMenu,
        { doctype: 'CRM Task', row: { name: '7', title: 'Call back' } },
        () => h('button', { 'data-row': '' }, 'Call back'),
      ),
  })
  app.provide(
    'timelineRecord',
    computed(() => page),
  )
  app.config.globalProperties.__ = (text) => text
  app.mount(root)
  await nextTick()
  return root.querySelector('[data-row]').parentElement
}

const shownLabels = () => labels(host.menus.at(-1).groups)

afterEach(() => {
  app?.unmount()
  root?.remove()
  host.isManager = false
  host.canDelete = true
  host.loadError = null
  host.loads.length = 0
  host.menus.length = 0
  host.forget.mockClear()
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

  it('loads nothing while the pointer rests on it', async () => {
    const area = await mountRow()
    area.dispatchEvent(new PointerEvent('pointerenter'))
    area.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }))
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(host.loads).toEqual([])
    expect(shownLabels()).toEqual([['Open'], ['Loading…']])
  })

  it('loads on the right button, quietly, then shows the dialog items', async () => {
    const area = await mountRow()
    area.dispatchEvent(new PointerEvent('pointerdown', { button: 2 }))
    await nextTick()
    await nextTick()
    expect(host.loads).toEqual([['CRM Task', '7', { toastLoadErrors: false }]])
    expect(shownLabels()[0]).toEqual(['Open', 'Open Deal'])
  })

  it('loads on the menu key too', async () => {
    const area = await mountRow()
    area.dispatchEvent(new MouseEvent('contextmenu'))
    await nextTick()
    expect(host.loads).toHaveLength(1)
  })

  it("leaves out its Open Deal on that deal's own timeline", async () => {
    const area = await mountRow({ doctype: 'CRM Deal', name: 'D-1' })
    area.dispatchEvent(new PointerEvent('pointerdown', { button: 2 }))
    await nextTick()
    await nextTick()
    expect(shownLabels()[0]).toEqual(['Open'])
  })

  it('keeps Open, with no toast, when its record does not load', async () => {
    host.loadError = 'PermissionError'
    const area = await mountRow()
    area.dispatchEvent(new PointerEvent('pointerdown', { button: 2 }))
    await nextTick()
    await nextTick()
    expect(shownLabels()).toEqual([['Open']])
    // its dialog loads it afresh, and says why
    expect(host.forget).toHaveBeenCalledWith('CRM Task', '7')
  })
})

describe('opensRecord', () => {
  const doc = { reference_doctype: 'CRM Deal', reference_docname: 'D-1' }
  const open = { name: 'Redirect Action', label: 'Open Deal' }

  it("is a record's Open Deal on that deal's page only", () => {
    expect(opensRecord(open, doc, { doctype: 'CRM Deal', name: 'D-1' })).toBe(
      true,
    )
    expect(opensRecord(open, doc, { doctype: 'CRM Deal', name: 'D-2' })).toBe(
      false,
    )
    expect(opensRecord(open, doc, { doctype: 'CRM Lead', name: 'D-1' })).toBe(
      false,
    )
    expect(opensRecord(open, doc, null)).toBe(false)
  })

  it('leaves every other header action alone', () => {
    const other = { name: 'Send reminder', label: 'Send reminder' }
    expect(opensRecord(other, doc, { doctype: 'CRM Deal', name: 'D-1' })).toBe(
      false,
    )
  })
})
