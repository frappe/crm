// List and Kanban page scripts (export default { ... }) through useListScript
// and useKanbanScript, next to class scripts, and CRM's own list.js and
// kanban.js files.
import { createApp, h, nextTick, reactive } from 'vue'

// the List and Kanban rows come with the list's controls; Form rows load alone
const controls = await vi.hoisted(async () =>
  (await import('../fixtures/listControls.js')).mockListControls(),
)
// the doctype:view of each Form rows request
const fetched = []
const call = vi.hoisted(() => vi.fn(async () => null))
const toast = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
}))
const formDialog = vi.hoisted(() => vi.fn())
const createDocument = vi.hoisted(() => vi.fn())
// New's first status: onOpen waits for the statuses to load
const statusesStore = vi.hoisted(() => {
  const statuses = () => ({ data: [], list: { promise: Promise.resolve() } })
  return vi.fn(() => ({ leadStatuses: statuses(), dealStatuses: statuses() }))
})

vi.mock('frappe-ui', () => ({
  createListResource: (options) => {
    const key = `${options.filters.dt}:${options.filters.view}`
    return {
      loading: false,
      list: { promise: Promise.resolve() },
      fetch: () => fetched.push(key),
    }
  },
  createResource: vi.fn(),
  call: (...args) => call(...args),
  toast,
}))
vi.mock('@/data/listControls', () => controls.module)
vi.mock('@/router', () => ({
  default: { push: vi.fn(), beforeEach() {}, afterEach() {}, onError() {} },
}))
vi.mock('@/stores/global', () => ({
  globalStore: () => ({ $dialog: vi.fn(), $socket: {}, makeCall: vi.fn() }),
}))
vi.mock('@/stores/meta', () => ({ getMeta: () => ({ doctypesMeta: {} }) }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ getUser: () => ({ role: 'Sales User' }) }),
}))
vi.mock('@/utils/session', () => ({ getSessionUser: () => 'jane@a.com' }))
vi.mock('@/composables/document', () => ({ createDocument }))
vi.mock('@/utils/dialogs', () => ({ createDialog: vi.fn() }))
vi.mock('@/utils/renderFieldLayoutDialog', () => ({
  renderFieldLayoutDialog: formDialog,
}))
vi.mock('@/stores/statuses', () => ({ statusesStore }))
// an action's form (ActionFormDialog), closed without a submit
const openActionForm = vi.hoisted(() => vi.fn(async () => null))
vi.mock('@/utils/actionForm', () => ({ openActionForm }))

const { useCardsScript, useKanbanScript, useListCreate, useListScript } =
  await import('@/data/listScript')
const { problemLog } = await import('@/pageScripts/problems')
const { getCellProperty, getColumnOverride, formatCell, getRowActionOptions } =
  await import('@/utils/pageExtensions')

let count = 0

// rows of a new doctype each time, so each test has only its own scripts
function newDoctype() {
  count += 1
  return `List Brief ${count}`
}

async function runList(doctype, scripts, list = listModel()) {
  const context = useListScript(doctype, list)
  controls.answer(
    doctype,
    scripts.map((script, i) => ({
      name: `${doctype} ${i}`,
      dt: doctype,
      view: 'List',
      script,
      is_standard: 0,
    })),
  )
  await context.ready
  return context
}

function listModel() {
  return reactive({ data: { records: [] }, reload: vi.fn() })
}

// the form of CRM's own create action
function createForm(context) {
  return context.create.actionLayers[0].item.form
}

function problems(script) {
  return problemLog.list(script).map((p) => [p.code, p.path])
}

describe('a List page script', () => {
  beforeEach(() => {
    call.mockClear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => vi.restoreAllMocks())

  it('adds header, row and bulk actions that run with page, the row or the names', async () => {
    const doctype = newDoctype()
    const list = listModel()
    const context = await runList(
      doctype,
      [
        `export default {
          header: { sync: { label: 'Sync', run: 'crm.api.sync' } },
          rowActions: {
            copy: { label: 'Copy', icon: 'lucide-copy', hidden: (page, row) => row.status === 'Lost', run: (page, row) => page.state.copied = row.name },
            close: { label: 'Close', run: 'crm.api.close' },
            never: { label: 'Never', hidden: true, run: () => {} },
          },
          bulkActions: {
            tag: { label: 'Tag', run: (page, names) => page.state.tagged = names },
            archive: { label: 'Archive', run: 'crm.api.archive' },
            gone: { label: 'Gone', hidden: (page) => page.selection.length > 0, run: () => {} },
          },
        }`,
      ],
      list,
    )
    expect(context.actions.map((a) => a.label)).toEqual(['Sync'])
    await context.actions[0].onClick(() => {})
    expect(call).toHaveBeenCalledWith('crm.api.sync', { doctype })

    expect(context.rowActions.map((a) => a.name)).toEqual(['copy', 'close'])
    const [copy, close] = context.rowActions
    expect(copy.condition({ status: 'Open' })).toBe(true)
    expect(copy.condition({ status: 'Lost' })).toBe(false)
    expect(
      getRowActionOptions(context.rowActions, { name: 'L1', status: 'Lost' }),
    ).toHaveLength(1)
    await close.onClick({ name: 'L1' })
    expect(call).toHaveBeenCalledWith('crm.api.close', { doctype, name: 'L1' })
    expect(list.reload).toHaveBeenCalledTimes(2)

    expect(context.bulkActions.map((a) => a.label)).toEqual([
      'Tag',
      'Archive',
      'Gone',
    ])
    await context.bulkActions[1].onClick({ selections: new Set(['L1', 'L2']) })
    expect(call).toHaveBeenCalledWith('crm.api.archive', {
      doctype,
      names: ['L1', 'L2'],
    })
    // page.selection is the list page's selection, so `hidden` follows it
    context.selection = ['L1']
    await nextTick()
    expect(context.bulkActions.map((a) => a.label)).toEqual(['Tag', 'Archive'])
  })

  it('passes the row and the names to a run function, after confirm and input', async () => {
    const doctype = newDoctype()
    const seen = {}
    globalThis.__seen = seen
    formDialog.mockResolvedValueOnce({ reason: 'Spam' })
    const context = await runList(doctype, [
      `export default {
        rowActions: { copy: { label: 'Copy', input: [{ fieldname: 'reason' }], run: (page, row, values) => { __seen.row = [page.doctype, row.name, values.reason] } } },
        bulkActions: { tag: { label: 'Tag', run: (page, names) => { __seen.names = names } } },
      }`,
    ])
    await context.rowActions[0].onClick({ name: 'L1' })
    await context.bulkActions[0].onClick({ selections: new Set(['L2']) })
    expect(seen).toEqual({ row: [doctype, 'L1', 'Spam'], names: ['L2'] })
    delete globalThis.__seen
  })

  it("reads a doctype's rows from its list controls, even when it has none", async () => {
    const doctype = newDoctype()
    await runList(doctype, [])
    await useListScript(doctype, listModel()).ready
    expect(controls.loads.filter((name) => name === doctype)).toHaveLength(2)
    expect(fetched.filter((key) => key.startsWith(doctype))).toEqual([])
  })

  it('stores columns, switches, fetch, create and emptyState', async () => {
    const doctype = newDoctype()
    const context = await runList(doctype, [
      `export default {
        columns: {
          status: { badge: { Open: 'green' }, format: (value) => value.toUpperCase() },
          priority: { icon: (value) => value === 'High' ? 'lucide-flame' : null },
          score: { render: (h, { value }) => h('b', value) },
        },
        switches: { open: { label: 'Open only', icon: 'lucide-eye', filters: { status: 'Open' }, default: true } },
        fetch: ['score', 'owner'],
        create: (page, values) => ({ made: [page.doctype, values] }),
        emptyState: { title: 'No briefs', docsLink: 'https://docs.frappe.io' },
      }`,
    ])
    const [status, priority, score] = context.columns
    expect(context.columns.map((c) => c.fieldname)).toEqual([
      'status',
      'priority',
      'score',
    ])
    const open = { status: 'Open', priority: 'High', score: 7 }
    expect(formatCell(status, open)).toBe('OPEN')
    expect(getCellProperty(status, 'badge', open)).toBe('green')
    expect(getCellProperty(status, 'badge', { status: 'Lost' })).toBeNull()
    expect(getColumnOverride(context.columns, 'priority')).toBe(priority)
    expect(getCellProperty(priority, 'icon', open)).toBe('lucide-flame')
    const el = document.createElement('div')
    createApp({
      render: () => h(score.component, { row: open, value: 7 }),
    }).mount(el)
    expect(el.innerHTML).toBe('<b>7</b>')

    expect(context.switches).toEqual([
      {
        name: 'open',
        label: 'Open only',
        icon: 'lucide-eye',
        filters: { status: 'Open' },
        default: true,
      },
    ])
    expect(context.fetch).toEqual(['score', 'owner'])
    expect(context.emptyState).toEqual({
      title: 'No briefs',
      docsLink: 'https://docs.frappe.io',
    })
    const { create } = useListCreate(doctype, context, vi.fn())
    expect(await create({ status: 'Open' })).toEqual({
      made: [doctype, { status: 'Open' }],
    })
    expect(createDocument).not.toHaveBeenCalled()
  })

  it("stores rowTitle; one that throws gives the row's own title", async () => {
    const context = await runList(newDoctype(), [
      `export default {
        rowTitle: (row) => row.other ? row.other.toUpperCase() : row.missing.name,
      }`,
    ])
    expect(context.rowTitle({ other: 'acme' })).toBe('ACME')
    expect(context.rowTitle({})).toBeUndefined()
  })

  it('stores bulkEdit, import, pageFilterLabel and autoReload', async () => {
    const script = `export default {
        bulkEdit: false,
        import: false,
        fetch: ['status'],
        pageFilterLabel: (filters) => filters.status ? 'Only ' + filters.status : filters.missing.name,
        autoReload: { seconds: 5, when: (row) => row.status === 'Running' || row.missing.name },
      }`
    const context = await runList(newDoctype(), [script])
    expect(context.bulkEdit).toBe(false)
    expect(context.import).toBe(false)
    expect(context.pageFilterLabel({ status: 'Open' })).toBe('Only Open')
    // one that throws leaves the chip its own text
    expect(context.pageFilterLabel({})).toBeUndefined()
    expect(context.autoReload.seconds).toBe(5)
    expect(context.autoReload.when({ status: 'Running' })).toBe(true)
    expect(context.autoReload.when({ status: 'Done' })).toBe(false)
  })

  it('refuses a bulkEdit that is not a boolean and an autoReload with no when', async () => {
    const doctype = newDoctype()
    await runList(doctype, [
      `export default { bulkEdit: 'no', autoReload: { seconds: '5', every: 2 } }`,
    ])
    expect(problems(`${doctype} 0`)).toEqual([
      ['wrong_type', 'bulkEdit'],
      ['wrong_type', 'autoReload.seconds'],
      ['unknown_property', 'autoReload.every'],
    ])
  })

  it('runs onOpen with page; a record command is not on the list', async () => {
    const doctype = newDoctype()
    await runList(doctype, [
      `export default {
        onOpen(page) {
          page.toast.info(page.selection.length + ' ' + page.user.name)
          page.save()
          page.doc
        },
      }`,
    ])
    expect(toast.info).toHaveBeenCalledWith('0 jane@a.com')
    expect(problems(`${doctype} 0`)).toEqual([
      ['not_on_page', 'page.save'],
      ['not_on_page', 'page.doc'],
    ])
  })

  it('keeps class script items, and a class create over a page create', async () => {
    const doctype = newDoctype()
    const className = doctype.replace(/\s+/g, '')
    const context = await runList(doctype, [
      `class ${className} {
        onRender() {
          this.columns = [{ fieldname: 'status', format: () => 'class' }]
          this.rowActions = [{ label: 'Class action', onClick() {} }]
          this.create = (values) => 'class create'
        }
      }`,
      `export default {
        columns: { status: { format: () => 'page' }, owner: { format: () => 'page' } },
        rowActions: { page: { label: 'Page action', run: () => {} } },
        create: () => 'page create',
      }`,
    ])
    expect(context.rowActions.map((a) => a.label)).toEqual([
      'Class action',
      'Page action',
    ])
    // the list draws the first column of a fieldname: the class script's
    expect(formatCell(getColumnOverride(context.columns, 'status'), {})).toBe(
      'class',
    )
    expect(context.columns.map((c) => c.fieldname)).toEqual([
      'status',
      'status',
      'owner',
    ])
    expect(context.create()).toBe('class create')
  })

  it('lets a later page script patch an earlier one by name', async () => {
    const doctype = newDoctype()
    const context = await runList(doctype, [
      `export default { rowActions: { copy: { label: 'Copy', run: () => {} } }, emptyState: { title: 'One' } }`,
      `export default { rowActions: { copy: { label: 'Copy name' } }, emptyState: { title: 'Two' } }`,
    ])
    expect(context.rowActions.map((a) => a.label)).toEqual(['Copy name'])
    expect(context.emptyState).toEqual({ title: 'Two' })
  })
})

describe('a Kanban page script', () => {
  beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}))
  afterEach(() => vi.restoreAllMocks())

  async function runKanban(doctype, scripts) {
    const context = useKanbanScript(doctype, listModel())
    controls.answer(
      doctype,
      scripts.map((script, i) => ({
        name: `${doctype} board ${i}`,
        dt: doctype,
        view: 'Kanban',
        script,
        is_standard: 0,
      })),
    )
    await context.ready
    return context
  }

  it('sets columns, counts and cardActions from a Kanban row, without unknown names', async () => {
    const doctype = newDoctype()
    const context = await runKanban(doctype, [
      `export default {
        columns: { website: { format: (value) => '@' + value } },
        counts: ['notes', 'likes'],
        cardActions: ['call', 'note'],
      }`,
    ])
    expect(context.columns.map((c) => c.fieldname)).toEqual(['website'])
    expect(context.counts).toEqual(['notes'])
    expect(context.cardActions).toEqual(['call', 'note'])
    expect(problems(`${doctype} board 0`)).toEqual([['unknown_item', 'counts']])
  })

  it('skips a class row: a Kanban row is a page script only', async () => {
    const doctype = newDoctype()
    const className = doctype.replace(/\s+/g, '')
    const context = await runKanban(doctype, [
      `class ${className} { onRender() { this.counts = ['tasks'] } }`,
    ])
    expect(context.counts).toBeNull()
    expect(problems(`${doctype} board 0`)).toEqual([['wrong_shape', '']])
  })
})

describe("CRM's own list.js and kanban.js", () => {
  beforeEach(() => statusesStore.mockClear())

  it('Leads: website column, the create action, the converted switch and the empty state', async () => {
    const context = useListScript('CRM Lead', listModel())
    await context.ready
    expect(statusesStore).toHaveBeenCalled()
    expect(context.columns.map((c) => c.fieldname)).toEqual(['website'])
    expect(
      formatCell(context.columns[0], { website: 'https://www.acme.com' }),
    ).toBe('acme.com')
    expect(createForm(context)).toMatchObject({ doctype: 'CRM Lead' })
    expect(context.switches).toEqual([
      {
        name: 'hide_converted',
        label: 'Hide converted leads',
        icon: 'lucide-eye-off',
        filters: { converted: 0 },
        default: true,
      },
    ])
    expect(context.emptyState).toMatchObject({
      title: 'No leads yet',
      docsLink: 'https://docs.frappe.io/crm/lead',
    })
    expect(context.emptyState.icon).toBeTruthy()
  })

  it('Deals: website column, the create action and the empty state, no switches', async () => {
    const context = useListScript('CRM Deal', listModel())
    await context.ready
    expect(statusesStore).toHaveBeenCalled()
    expect(context.columns.map((c) => c.fieldname)).toEqual(['website'])
    expect(createForm(context)).toMatchObject({ doctype: 'CRM Deal' })
    expect(context.switches).toEqual([])
    expect(context.emptyState.title).toBe('No deals yet')
  })

  it('Organizations and Contacts: their columns', async () => {
    const organizations = useListScript('CRM Organization', listModel())
    const contacts = useListScript('Contact', listModel())
    await Promise.all([organizations.ready, contacts.ready])
    expect(organizations.columns.map((c) => c.fieldname)).toEqual(['website'])
    expect(organizations.create).toBeNull()
    expect(contacts.columns.map((c) => c.fieldname)).toEqual(['company_name'])
    expect(contacts.columns[0].component).toBeTruthy()
    expect(createForm(contacts)).toMatchObject({ doctype: 'Contact' })
  })

  it('Deal kanban: website, four counts and note, task, call', async () => {
    const context = useKanbanScript('CRM Deal', listModel())
    await context.ready
    expect(context.columns.map((c) => c.fieldname)).toEqual(['website'])
    expect(context.counts).toEqual(['emails', 'comments', 'notes', 'tasks'])
    expect(context.cardActions).toEqual(['note', 'task', 'call'])
  })

  it('Tasks: status, priority and due date cells (taskColumns.test.js), Create in the task dialog', async () => {
    const context = useListScript('CRM Task', listModel())
    await context.ready
    expect(context.columns.map((c) => c.fieldname)).toEqual([
      'status',
      'priority',
      'due_date',
    ])
    const [status, priority, due] = context.columns
    expect(getCellProperty(status, 'icon', { status: 'Done' })).toBe(
      'crm-task-done',
    )
    expect(getCellProperty(priority, 'icon', { priority: 'Low' })).toBe(
      'crm-priority-low',
    )
    expect(due.tooltip).toBeTypeOf('function')
    expect(context.emptyState.title).toBe('No tasks yet')

    await useListCreate('CRM Task', context, vi.fn()).create({ status: 'Todo' })
    expect(openActionForm).toHaveBeenLastCalledWith(
      expect.objectContaining({
        form: { doctype: 'CRM Task', layout: 'Quick Entry' },
        values: { status: 'Todo' },
      }),
    )
    expect(createDocument).not.toHaveBeenCalled()
  })

  it('Call Log list: cells, a right-click by the call, and Create stays on the list', async () => {
    const context = useListScript('CRM Call Log', listModel())
    await context.ready
    expect(context.columns.map((c) => c.fieldname)).toEqual([
      'caller',
      'receiver',
      'type',
      'status',
      'duration',
      'from',
      'to',
    ])
    const to = context.columns.find((c) => c.fieldname === 'to')
    expect(to.fieldActions).toBeTypeOf('function')
    expect(context.rowActions.map((a) => a.name)).toEqual([
      'call_back',
      'call_again',
      'create_lead',
    ])
    // calling is not set up in the test, so only Create Lead shows, on an unknown number
    const unknown = {
      name: 'c1',
      type: 'Incoming',
      status: 'Completed',
      _reference: null,
    }
    const shown = getRowActionOptions(context.rowActions, unknown)
    expect(shown.map((o) => o.label)).toEqual(['Create Lead'])
    const linked = {
      ...unknown,
      _reference: { doctype: 'CRM Lead', name: 'L1' },
    }
    expect(getRowActionOptions(context.rowActions, linked)).toEqual([])
    expect(context.emptyState.title).toBe('No call logs yet')
    // a phone row's title is the other party, through rowTitle
    expect(
      context.rowTitle({
        type: 'Incoming',
        from: '+12125550147',
        _contact: { full_name: 'Acme Corp' },
      }),
    ).toBe('Acme Corp')

    await useListCreate('CRM Call Log', context, vi.fn()).create({})
    expect(openActionForm.mock.calls.at(-1)[0].form.doctype).toBe(
      'CRM Call Log',
    )
    expect(createDocument).not.toHaveBeenCalled()
  })

  it('Task kanban: the list cells, with no counts and no "+"', async () => {
    const context = useKanbanScript('CRM Task', listModel())
    await context.ready
    expect(context.columns.map((c) => c.fieldname)).toEqual([
      'status',
      'priority',
      'due_date',
    ])
    expect(context.counts).toEqual([])
    expect(context.cardActions).toEqual([])
  })

  it('Notes: cards.js says what a card shows; a Cards view asks for no script rows', async () => {
    const context = useCardsScript('FCRM Note', listModel())
    await context.ready
    expect(context.title).toBe('title')
    expect(context.subtitle).toBe('reference_docname')
    expect(context.body).toBe('content')
    expect(context.bodyLines).toBe(3)
    expect(context.footer).toEqual(['owner', 'modified'])
    expect(context.columns).toEqual([])
    expect(fetched).not.toContain('FCRM Note:Cards')
  })

  it('Notes: Create opens the note dialog and the empty state is its own', async () => {
    const context = useListScript('FCRM Note', listModel())
    await context.ready
    expect(typeof context.create).toBe('function')
    expect(context.emptyState.title).toBe('No notes yet')
    expect(context.emptyState.docsLink).toBe('https://docs.frappe.io/crm/note')
  })

  it('Data Import list: file name title, status badge, no bulk Edit or Import, reload while running', async () => {
    const context = useListScript('Data Import', listModel())
    await context.ready
    const file = context.columns.find((c) => c.fieldname === 'import_file')
    const row = {
      name: 'CRM Lead Import-00014',
      import_file: '/private/files/leads-march.csv',
      status: 'Partial Success',
      reference_doctype: 'CRM Lead',
    }
    expect(formatCell(file, row)).toBe('leads-march.csv')
    const sheet = {
      import_file: null,
      google_sheets_url: 'https://docs.google.com/x',
    }
    expect(formatCell(file, sheet)).toBe('Google Sheet')
    expect(getCellProperty(file, 'icon', sheet)).toBe('lucide-link')
    expect(context.rowTitle(row)).toBe('leads-march.csv')
    const status = context.columns.find((c) => c.fieldname === 'status')
    expect(getCellProperty(status, 'badge', row)).toBe('amber')
    expect(getCellProperty(status, 'badge', { status: 'Error' })).toBe('red')
    const records = context.columns.find(
      (c) => c.fieldname === 'reference_doctype',
    )
    expect(formatCell(records, row)).toBe('Leads')
    const type = context.columns.find((c) => c.fieldname === 'import_type')
    expect(formatCell(type, { import_type: 'Update Existing Records' })).toBe(
      'Update',
    )
    expect(context.bulkEdit).toBe(false)
    expect(context.import).toBe(false)
    expect(context.autoReload.seconds).toBe(5)
    expect(context.autoReload.when({ status: 'In Progress' })).toBe(true)
    expect(context.autoReload.when(row)).toBe(false)
    expect(
      context.pageFilterLabel({
        reference_doctype: 'CRM Lead',
        status: 'Pending',
      }),
    ).toBe('Pending · Leads')
    expect(context.pageFilterLabel({ owner: 'a@b.com' })).toBeUndefined()
    // "View imported records" shows only where the import brought records in
    expect(getRowActionOptions(context.rowActions, row).length).toBe(1)
    expect(
      getRowActionOptions(context.rowActions, { ...row, status: 'Error' }),
    ).toEqual([])
    expect(context.emptyState.title).toBe('No imports yet')
  })

  it('report no problems', async () => {
    await useListScript('Data Import', listModel()).ready
    await useKanbanScript('CRM Lead', listModel()).ready
    await useKanbanScript('CRM Task', listModel()).ready
    await useListScript('CRM Task', listModel()).ready
    await useListScript('CRM Call Log', listModel()).ready
    await useListScript('FCRM Note', listModel()).ready
    await useCardsScript('FCRM Note', listModel()).ready
    for (const name of [
      'doctypes/crm_lead/list',
      'doctypes/crm_deal/list',
      'doctypes/contact/list',
      'doctypes/crm_organization/list',
      'doctypes/crm_lead/kanban',
      'doctypes/crm_deal/kanban',
      'doctypes/crm_task/list',
      'doctypes/crm_task/kanban',
      'doctypes/crm_call_log/list',
      'doctypes/data_import/list',
      'doctypes/fcrm_note/list',
      'doctypes/fcrm_note/cards',
    ]) {
      expect(problems(name), name).toEqual([])
    }
  })
})

// last: it gives the Call Log list a site script for the rest of the file
describe("a site List script on CRM's row action", () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => vi.restoreAllMocks())

  it("keeps the run of CRM's row action under a site script's patch, and refuses it", async () => {
    statusesStore.mockReturnValue({ leadStatuses: { data: [] } })
    const context = await runList('CRM Call Log', [
      `export default { rowActions: { create_lead: { label: 'Make lead', run: () => { window.__siteRun = true } } } }`,
    ])
    const action = context.rowActions.find((a) => a.name === 'create_lead')
    expect(action.label).toBe('Make lead')
    // CRM's Create Lead opens its form and calls its method; the site's run never replaces it
    openActionForm.mockImplementationOnce(async ({ values, submit }) => ({
      result: await submit({ ...values, first_name: 'S' }, {}),
    }))
    await action.onClick({ name: 'c1', type: 'Incoming', status: 'Completed' })
    expect(call).toHaveBeenCalledWith(
      'crm.fcrm.doctype.crm_call_log.crm_call_log.create_lead_from_call_log',
      expect.objectContaining({ call_log: 'c1' }),
    )
    expect(openActionForm).toHaveBeenCalled()
    expect(openActionForm.mock.calls.at(-1)[0].form).toEqual({
      doctype: 'CRM Lead',
      layout: 'Quick Entry',
    })
    expect(window.__siteRun).toBeUndefined()
    expect(problems('CRM Call Log 0')).toEqual([
      ['not_patchable', 'rowActions.create_lead.run'],
    ])
  })

  it('drops run, args and form only from the actions an app file adds', async () => {
    const { withoutActionReplaces } = await import('@/pageScripts/index')
    const run = () => {}
    const definition = {
      header: { convert: { label: 'Go', run, form: {} }, own: { run } },
      rowActions: { create_lead: { beforeRun: run, args: run }, copy: { run } },
      emptyState: { title: 'x' },
    }
    expect(
      withoutActionReplaces(definition, {
        header: ['convert'],
        rowActions: ['create_lead'],
      }),
    ).toEqual({
      header: { convert: { label: 'Go' }, own: { run } },
      rowActions: { create_lead: { beforeRun: run }, copy: { run } },
      emptyState: { title: 'x' },
    })
  })
})
