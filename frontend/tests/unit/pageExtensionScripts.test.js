import { nextTick, reactive } from 'vue'

// one list resource per getScript call, keyed by view, as Form rows load
const listResources = {}
// List and Kanban rows come with the list's controls
const controls = await vi.hoisted(async () =>
  (await import('../fixtures/listControls.js')).mockListControls(),
)

vi.mock('@/data/userLayout', () => ({
  USER_LAYOUT: 'user-layout',
  getUserLayout: () => ({
    data: {},
    fetched: true,
    promise: Promise.resolve(),
  }),
  hasUserLayout: (layout) => Boolean(layout) && Object.keys(layout).length > 0,
}))
vi.mock('@/data/listControls', () => controls.module)
vi.mock('frappe-ui', () => ({
  createListResource: (options) => {
    listResources[options.filters.view] = options
    return {
      loading: false,
      list: { promise: Promise.resolve() },
      fetch: vi.fn(),
    }
  },
  createResource: vi.fn(),
  call: vi.fn(),
  toast: { error: vi.fn() },
}))
const makeCall = vi.fn()
vi.mock('@/stores/global', () => ({
  globalStore: () => ({ $dialog: vi.fn(), $socket: {}, makeCall }),
}))
const openSettings = vi.fn()
vi.mock('@/composables/settings', () => ({ openSettings }))
// Quick Entry
const createDocument = vi.fn()
vi.mock('@/composables/document', () => ({ createDocument }))
vi.mock('@/stores/meta', () => ({ getMeta: () => ({ doctypesMeta: {} }) }))
vi.mock('@/router', () => ({
  default: {
    push: vi.fn(),
    beforeEach: vi.fn(),
    afterEach: vi.fn(),
    onError: vi.fn(),
  },
}))
vi.mock('@/utils/renderFieldLayoutDialog', () => ({
  renderFieldLayoutDialog: vi.fn(),
}))
// the default create's form: submit as the dialog does, with the values shown
const openActionForm = vi.fn(async ({ values, submit }) => ({
  result: await submit(values, {}),
}))
vi.mock('@/utils/actionForm', () => ({ openActionForm }))

const { getScript, getFileScriptLoader, getHelperNames } = await import(
  '@/data/script'
)
const { defineSettings, getHeaderItems, getSettingStores } = await import(
  '@/data/scriptSettings'
)
const { useKanbanScript, useListCreate, useListScript } = await import(
  '@/data/listScript'
)
const { getCardActions } = await import('@/utils/kanbanCard')
const { getLinkFilters, getNewValues, useLinkedListCreate } = await import(
  '@/data/linkedList'
)
const { setupCustomizations, setupListCustomizations } = await import('@/utils')

// a doctype CRM has no code for
const DOCTYPE = 'Project Brief'

function loadRows(view, scripts, doctype = DOCTYPE) {
  const rows = scripts.map((script, i) => ({
    name: `${view}-${i}-${Math.random()}`,
    dt: doctype,
    view,
    script,
  }))
  if (view === 'Form') listResources.Form.onSuccess(rows)
  else controls.answer(doctype, rows)
}

// rows add up per doctype, so a test that needs only its own names another one
async function runRecordScript(script, doctype = DOCTYPE) {
  const document = reactive({ doc: { name: 'PB-1', status: 'Open' } })
  const { setupScript } = getScript(doctype)
  loadRows('Form', [script])
  const controllers = (await setupScript(document, {})) || []
  for (const controller of controllers) await controller.onRender?.()
  return document
}

describe('record settings on a generic doctype', () => {
  it('stores header, tabs, tabOrder, panelSections and statuses', async () => {
    const document = await runRecordScript(`
      class ProjectBrief {
        onRender() {
          this.header = [{ label: 'Approve', onClick() {} }]
          this.tabs = [{ name: 'Deals', linkedList: { doctype: 'CRM Deal', fieldname: 'project' } }]
          this.tabOrder = ['deals', 'details']
          this.panelSections = [{ name: 'score', component: {} }]
          this.statuses = ['Open']
        }
      }
    `)
    expect(document.actions.map((a) => a.label)).toEqual(['Approve'])
    expect(document.tabs[0].linkedList.doctype).toBe('CRM Deal')
    expect(document.tabOrder).toEqual(['deals', 'details'])
    expect(document.panelSections[0].name).toBe('score')
    expect(document.statuses).toEqual(['Open'])
  })

  it('keeps the old actions name working, with one deprecation warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const document = await runRecordScript(
      `class OldBrief {
        onRender() {
          this.actions = [{ label: 'One' }]
          this.actions = [...this.actions, { label: 'Two' }]
          this.actions.push({ label: 'Three' })
        }
      }`,
      'Old Brief',
    )
    expect(getHeaderItems(document).map((a) => a.label)).toEqual([
      'One',
      'Two',
      'Three',
    ])
    const deprecations = warn.mock.calls.filter(([message]) =>
      message.includes('"actions" is deprecated'),
    )
    expect(deprecations).toHaveLength(1)
    warn.mockRestore()
  })

  it('keeps the bundled header when an old script assigns this.actions', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const document = reactive({ doc: { name: 'PB-1' } })
    const { setupScript } = getScript('Lead Brief')
    loadRows('Form', [
      `class LeadBrief { onRender() { this.header = [{ label: 'Convert' }] } }`,
      // a v16 script: its own list, set while the header is set
      `class LeadBrief { onLoad() { this.actions = [{ label: 'Desk' }] } }`,
      // v16 scripts share this.actions: drop their own items, then add them
      `class LeadBrief {
        onLoad() {
          this.actions = this.actions.filter((a) => a.label !== 'Sync').concat([{ label: 'Sync' }])
        }
      }`,
    ])
    const [bundled, ...old] = await setupScript(document, {})
    // onLoad and onRender run at the same time: either may set its list last
    bundled.onRender()
    for (const controller of old) await controller.onLoad()
    bundled.onRender()
    expect(getHeaderItems(document).map((a) => a.label)).toEqual([
      'Convert',
      'Desk',
      'Sync',
    ])
    warn.mockRestore()
  })

  it('resets a setting of the wrong type', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const document = await runRecordScript(`
      class ProjectBrief { onRender() { this.tabOrder = 'deals' } }
    `)
    expect(document.tabOrder).toEqual([])
    warn.mockRestore()
  })
})

describe('list controller on a generic doctype', () => {
  it('runs onLoad and onRender and stores the list settings', async () => {
    const list = reactive({ data: { records: [] }, reload: vi.fn() })
    const context = useListScript(DOCTYPE, list)
    loadRows('List', [
      `class ProjectBrief {
        onLoad() { this.loaded = true }
        onRender() {
          this.columns = [{ fieldname: 'website', format: (v) => v.toUpperCase() }]
          this.rowActions = [{ label: 'Copy', onClick: (row) => row.name }]
          this.bulkActions = [{ label: 'Archive', onClick: () => this.list.reload() }]
          this.header = [{ label: 'Sync', width: typeof this.isPhone.value }]
          this.create = (values) => values
        }
      }`,
    ])
    await vi.waitFor(() => expect(context.columns).toHaveLength(1))
    expect(context.columns[0].format('a')).toBe('A')
    expect(context.rowActions[0].label).toBe('Copy')
    expect(context.actions[0].label).toBe('Sync')
    // this.isPhone is the read-only phone ref
    expect(context.actions[0].width).toBe('boolean')
    expect(context.create({ a: 1 })).toEqual({ a: 1 })
    context.bulkActions[0].onClick()
    expect(list.reload).toHaveBeenCalled()
  })
})

describe('kanban controller', () => {
  const list = reactive({ data: null, reload: vi.fn() })
  const can = { note: true, task: true, call: true }

  it('runs the bundled kanban.js: its card columns, counts and card actions', async () => {
    const context = useKanbanScript('CRM Lead', list)
    await context.ready
    expect(context.columns.map((c) => c.fieldname)).toEqual(['website'])
    expect(context.counts).toEqual(['emails', 'comments', 'notes', 'tasks'])
    expect(context.cardActions).toEqual(['note', 'task', 'call'])
    // the old class setting stays for old kanban classes
    expect(context.activityTabs).toEqual([])
    const { cardActions } = context
    expect(
      getCardActions({ cardActions, can, phone: '1' }).map((a) => a.key),
    ).toEqual(['note', 'task', 'call'])
  })

  it('gives a card with no kanban.js no note, task or call', async () => {
    const context = useKanbanScript(DOCTYPE, list)
    await context.ready
    expect(context.columns).toEqual([])
    expect(context.counts).toBeNull()
    expect(context.activityTabs).toEqual([])
    const activityTabs = context.activityTabs
    expect(getCardActions({ activityTabs, can, phone: '1' })).toEqual([])
  })

  it('keeps activityTabs a Kanban setting, checked as a list', () => {
    expect(Object.keys(getSettingStores('Kanban'))).toEqual([
      'columns',
      'counts',
      'activityTabs',
    ])
    expect(getSettingStores('List')).not.toHaveProperty('activityTabs')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    class Card {}
    defineSettings(Card, 'Kanban')
    const card = new Card()
    card._originalDocumentContext = { activityTabs: [] }
    card.activityTabs = 'notes'
    expect(card.activityTabs).toEqual([])
    card.activityTabs = ['notes']
    expect(card.activityTabs).toEqual(['notes'])
    warn.mockRestore()
  })

  it('drops the counts it does not know, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    class Card {}
    defineSettings(Card, 'Kanban')
    const card = new Card()
    card._originalDocumentContext = { counts: null }
    card.counts = ['notes', 'likes', 'emails']
    expect(card.counts).toEqual(['notes', 'emails'])
    expect(warn.mock.calls[0][0]).toContain('"counts" has unknown names')
    warn.mockRestore()
  })
})

describe("a v16 script's own names", () => {
  it('keep a newer helper out of a script that declares that name', () => {
    const helpers = { h: 1, isPhone: 2, crm: 3, call: 4, toast: 5 }
    expect(getHelperNames('class A {}', helpers)).toEqual(Object.keys(helpers))
    const script = `
      const h = (tag) => tag
      let { isPhone } = window
      class crm {}
      const call = 1
    `
    expect(getHelperNames(script, helpers)).toEqual(['call', 'toast'])
  })

  it('let such a script load, with the helpers it did not declare', async () => {
    const document = await runRecordScript(
      `const h = (label) => ({ label })
      class OwnHelper {
        onRender() { this.header = [h(typeof call), h(typeof this.h)] }
      }`,
      'Own Helper',
    )
    expect(document.actions.map((a) => a.label)).toEqual([
      'function',
      'function',
    ])
  })
})

describe('helpers on a list controller', () => {
  it('get crm.makePhoneCall and crm.openSettings, as a record controller does', async () => {
    const context = useListScript(DOCTYPE, reactive({}))
    loadRows('List', [
      `class ProjectBrief {
        onRender() {
          this.header = [
            { label: 'Call', onClick: () => this.crm.makePhoneCall('+911234') },
            { label: 'Settings', onClick: () => this.crm.openSettings('email-templates') },
          ]
        }
      }`,
    ])
    await context.ready
    context.actions.forEach((action) => action.onClick())
    expect(makeCall).toHaveBeenCalledWith('+911234')
    expect(openSettings).toHaveBeenCalledWith('email-templates')
  })
})

describe('old actions on a list controller', () => {
  it('show after the header, which they cannot replace', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const context = useListScript('Old List', reactive({ data: {} }))
    loadRows(
      'List',
      [
        `class OldList { onRender() { this.header = [{ label: 'Sync' }] } }`,
        `class OldList { onRender() { this.actions = [{ label: 'Old' }] } }`,
      ],
      'Old List',
    )
    await context.ready
    expect(getHeaderItems(context).map((a) => a.label)).toEqual(['Sync', 'Old'])
    warn.mockRestore()
  })
})

describe('a list create', () => {
  beforeEach(() => createDocument.mockClear())

  it('waits for the scripts, then calls their create with the defaults', async () => {
    const script = useListScript(DOCTYPE, reactive({}))
    const { create } = useListCreate(DOCTYPE, script, vi.fn())
    // clicked before the rows load
    const created = create({ status: 'Open' })
    loadRows('List', [
      `class ProjectBrief { onLoad() { this.create = (values) => ({ made: values }) } }`,
    ])
    expect(await created).toEqual({ made: { status: 'Open' } })
    expect(createDocument).not.toHaveBeenCalled()
  })

  it("opens the scripts' dialog with the defaults", async () => {
    const component = { name: 'NewBrief' }
    const script = reactive({
      ready: null,
      create: { component, props: { a: 1 } },
    })
    const { create, dialog } = useListCreate(DOCTYPE, script, vi.fn())
    await create({ status: 'Won' })
    expect(dialog).toMatchObject({
      show: true,
      defaults: { status: 'Won' },
      props: { a: 1 },
    })
    expect(dialog.component.name).toBe('NewBrief')
    expect(createDocument).not.toHaveBeenCalled()
  })

  it('opens Quick Entry when the scripts set no create', async () => {
    const onCreated = vi.fn()
    const { call } = await import('frappe-ui')
    call.mockResolvedValueOnce({ name: 'PB-1' })
    const { create } = useListCreate(
      DOCTYPE,
      reactive({ create: null }),
      onCreated,
    )
    await create({ status: 'Lost' })
    expect(openActionForm).toHaveBeenCalledWith(
      expect.objectContaining({
        form: { doctype: DOCTYPE, layout: 'Quick Entry' },
        values: { status: 'Lost' },
      }),
    )
    expect(call).toHaveBeenCalledWith('frappe.client.insert', {
      doc: { doctype: DOCTYPE, status: 'Lost' },
    })
    expect(onCreated).toHaveBeenCalledWith({ name: 'PB-1' })
  })
})

describe("a linkedList tab's create", () => {
  const LINK = { doctype: DOCTYPE, fieldname: 'organization' }
  const linkedList = (link = LINK) => ({
    resource: { data: null, reload: vi.fn() },
    getNewValues: () => getNewValues(link, 'Acme'),
  })

  beforeEach(() => createDocument.mockClear())

  it("calls the linked doctype's list create with the link, then reloads", async () => {
    const list = linkedList()
    const { create } = useLinkedListCreate(DOCTYPE, list)
    loadRows('List', [
      `class ProjectBrief { onLoad() { this.create = (values) => { window.linkedValues = values } } }`,
    ])
    await create()
    expect(window.linkedValues).toEqual({ organization: 'Acme' })
    delete window.linkedValues
    expect(list.resource.reload).toHaveBeenCalledOnce()
    expect(createDocument).not.toHaveBeenCalled()
  })

  it('opens Quick Entry with the link when the linked doctype sets no create', async () => {
    const list = linkedList()
    // rows stay loaded per doctype, so one with none of its own
    const { create } = useLinkedListCreate('Plain Brief', list)
    controls.answer('Plain Brief', [])
    const { call } = await import('frappe-ui')
    call.mockResolvedValueOnce({ name: 'PB-2' })
    await create()
    const [{ form, values }] = openActionForm.mock.calls.at(-1)
    expect([form.doctype, values]).toEqual([
      'Plain Brief',
      { organization: 'Acme' },
    ])
    expect(list.resource.reload).toHaveBeenCalledOnce()
  })

  it('runs the list scripts once per visit, however often the tab opens', () => {
    const list = linkedList()
    useLinkedListCreate(DOCTYPE, list)
    const script = list.script
    // the tab closes and opens again: its component mounts again
    useLinkedListCreate(DOCTYPE, list)
    expect(list.script).toBe(script)
  })

  it("reloads when the linked doctype's create dialog closes", async () => {
    const list = linkedList()
    const { create, dialog } = useLinkedListCreate(DOCTYPE, list)
    loadRows('List', [
      `class ProjectBrief { onLoad() { this.create = { component: { name: 'NewBrief' } } } }`,
    ])
    await create()
    expect(dialog).toMatchObject({
      show: true,
      defaults: { organization: 'Acme' },
    })
    dialog.show = false
    await nextTick()
    expect(list.resource.reload).toHaveBeenCalledOnce()
  })

  it("gives the create dialog the tab's own defaults", async () => {
    const list = linkedList({
      ...LINK,
      childDoctype: 'Brief Contacts',
      fieldname: 'contact',
      defaults: async () => ({ contact: 'Jane' }),
    })
    const { create, dialog } = useLinkedListCreate(DOCTYPE, list)
    await create()
    expect(dialog.defaults).toEqual({ contact: 'Jane' })
  })
})

describe('a linkedList', () => {
  it('filters by its Link field, or through a row of its child table', () => {
    expect(getLinkFilters({ fieldname: 'organization' }, 'Acme')).toEqual({
      filters: { organization: 'Acme' },
    })
    expect(
      getLinkFilters(
        { childDoctype: 'CRM Contacts', fieldname: 'contact' },
        'Jane',
      ),
    ).toEqual({
      filters: {},
      child_filter: {
        doctype: 'CRM Contacts',
        fieldname: 'contact',
        value: 'Jane',
      },
    })
  })

  it('starts a New record from the link, with its defaults over it', async () => {
    const link = { fieldname: 'organization' }
    expect(await getNewValues(link, 'Acme')).toEqual({ organization: 'Acme' })
    expect(
      await getNewValues({ ...link, defaults: { stage: 'New' } }, 'Acme'),
    ).toEqual({ organization: 'Acme', stage: 'New' })
    expect(
      await getNewValues({ ...link, defaults: async () => null }, 'Acme'),
    ).toEqual({ organization: 'Acme' })
    // a field of a child table is no field of the new record
    expect(
      await getNewValues({
        childDoctype: 'CRM Contacts',
        fieldname: 'contact',
      }),
    ).toEqual({})
  })
})

describe('old function-style scripts', () => {
  it('give actions and statuses on a generic record page', async () => {
    const scripts = [
      {
        script: `function setupForm({ doc }) {
          return { actions: [{ label: 'Old ' + doc.name }], statuses: ['Open'] }
        }`,
      },
      { script: 'class ProjectBrief { onRender() {} }' },
    ]
    const result = await setupCustomizations(scripts, { doc: { name: 'PB-1' } })
    expect(result.actions.map((a) => a.label)).toEqual(['Old PB-1'])
    expect(result.statuses).toEqual(['Open'])
  })

  it('give bulk actions under either name, and skip class scripts', async () => {
    const data = {
      list_script: [
        `function setupList() { return { bulk_actions: [{ label: 'A' }] } }`,
        `function setupList() { return { bulkActions: [{ label: 'B' }] } }`,
        'class ProjectBrief { onRender() {} }',
        `const setupList = async () => ({ bulkActions: [{ label: 'C' }] })`,
      ],
    }
    const result = await setupListCustomizations(data, {})
    expect(result.bulkActions.map((a) => a.label)).toEqual(['A', 'B', 'C'])
  })
})

describe('bundled files', () => {
  it('finds record, list and kanban files in .js or .ts', () => {
    const modules = {
      '../../../crm/crm_pages/doctypes/project_brief/record.ts': 'record-ts',
      '../../../crm/crm_pages/doctypes/project_brief/list.js': 'list-js',
      '../../../crm/crm_pages/doctypes/crm_task/record.js': 'task',
    }
    expect(getFileScriptLoader(modules, DOCTYPE, 'Form')).toBe('record-ts')
    expect(getFileScriptLoader(modules, DOCTYPE, 'List')).toBe('list-js')
    expect(getFileScriptLoader(modules, 'CRM Task', 'Form')).toBe('task')
    const kanban = {
      '../../../crm/crm_pages/doctypes/project_brief/kanban.js': 'kanban-js',
    }
    expect(getFileScriptLoader(kanban, DOCTYPE, 'Kanban')).toBe('kanban-js')
    expect(getFileScriptLoader(modules, 'CRM Lead', 'Form')).toBeNull()
  })

  it('loads a typed .ts controller', async () => {
    const module = await import('../fixtures/projectBriefRecord.ts')
    expect(typeof module.ProjectBrief).toBe('function')
    expect(new module.ProjectBrief().greeting('Acme')).toBe('Hello Acme')
  })

  it('ship as record.js, list.js, kanban.js and cards.js files', async () => {
    const files = import.meta.glob(
      '../../../crm/crm_pages/doctypes/*/*.{js,ts}',
    )
    expect(Object.keys(files).sort()).toEqual([
      '../../../crm/crm_pages/doctypes/contact/list.js',
      '../../../crm/crm_pages/doctypes/contact/record.js',
      '../../../crm/crm_pages/doctypes/crm_call_log/callActions.js',
      '../../../crm/crm_pages/doctypes/crm_call_log/callColumns.js',
      '../../../crm/crm_pages/doctypes/crm_call_log/callCommands.js',
      '../../../crm/crm_pages/doctypes/crm_call_log/list.js',
      '../../../crm/crm_pages/doctypes/crm_call_log/record.js',
      '../../../crm/crm_pages/doctypes/crm_deal/kanban.js',
      '../../../crm/crm_pages/doctypes/crm_deal/list.js',
      '../../../crm/crm_pages/doctypes/crm_deal/record.js',
      '../../../crm/crm_pages/doctypes/crm_lead/kanban.js',
      '../../../crm/crm_pages/doctypes/crm_lead/list.js',
      '../../../crm/crm_pages/doctypes/crm_lead/record.js',
      '../../../crm/crm_pages/doctypes/crm_organization/list.js',
      '../../../crm/crm_pages/doctypes/crm_organization/record.js',
      '../../../crm/crm_pages/doctypes/crm_task/kanban.js',
      '../../../crm/crm_pages/doctypes/crm_task/list.js',
      '../../../crm/crm_pages/doctypes/crm_task/record.js',
      '../../../crm/crm_pages/doctypes/data_import/importColumns.js',
      '../../../crm/crm_pages/doctypes/data_import/list.js',
      '../../../crm/crm_pages/doctypes/fcrm_note/cards.js',
      '../../../crm/crm_pages/doctypes/fcrm_note/list.js',
      '../../../crm/crm_pages/doctypes/fcrm_note/record.js',
    ])
  })
})
