import { nextTick, reactive } from 'vue'

// one list resource per getScript call, keyed by view, as CRM Form Script rows load
const listResources = {}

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

const { getScript, getFileScriptLoader } = await import('@/data/script')
const { useListCreate, useListScript } = await import('@/data/listScript')
const { getLinkFilters, getNewValues, useLinkedListCreate } = await import(
  '@/data/linkedList'
)
const { setupCustomizations, setupListCustomizations } = await import('@/utils')

// a doctype CRM has no code for
const DOCTYPE = 'Project Brief'

function loadRows(view, scripts) {
  listResources[view].onSuccess(
    scripts.map((script, i) => ({
      name: `${view}-${i}-${Math.random()}`,
      dt: DOCTYPE,
      view,
      script,
    })),
  )
}

async function runRecordScript(script) {
  const document = reactive({ doc: { name: 'PB-1', status: 'Open' } })
  const { setupScript } = getScript(DOCTYPE)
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
    const document = await runRecordScript(`
      class ProjectBrief {
        onRender() {
          this.actions = [{ label: 'One' }]
          this.actions = [...this.actions, { label: 'Two' }]
          this.header.push({ label: 'Three' })
        }
      }
    `)
    expect(document.actions.map((a) => a.label)).toEqual([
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
    const { create } = useListCreate(
      DOCTYPE,
      reactive({ create: null }),
      onCreated,
    )
    await create({ status: 'Lost' })
    expect(createDocument).toHaveBeenCalledWith(
      DOCTYPE,
      { status: 'Lost' },
      null,
      onCreated,
    )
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
    listResources.List.onSuccess([])
    await create()
    const [doctype, values, , onCreated] = createDocument.mock.calls[0]
    expect([doctype, values]).toEqual(['Plain Brief', { organization: 'Acme' }])
    onCreated({ name: 'PB-2' })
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
  it('finds record and list files in .js or .ts', () => {
    const modules = {
      '../doctypes/project_brief/record.ts': 'record-ts',
      '../doctypes/project_brief/list.js': 'list-js',
      '../doctypes/crm_task/record.js': 'task',
    }
    expect(getFileScriptLoader(modules, DOCTYPE, 'Form')).toBe('record-ts')
    expect(getFileScriptLoader(modules, DOCTYPE, 'List')).toBe('list-js')
    expect(getFileScriptLoader(modules, 'CRM Task', 'Form')).toBe('task')
    expect(getFileScriptLoader(modules, 'CRM Lead', 'Form')).toBeNull()
  })

  it('loads a typed .ts controller', async () => {
    const module = await import('../fixtures/projectBriefRecord.ts')
    expect(typeof module.ProjectBrief).toBe('function')
    expect(new module.ProjectBrief().greeting('Acme')).toBe('Hello Acme')
  })

  it('ship as record.js and list.js files', async () => {
    const files = import.meta.glob('../../src/doctypes/*/*.{js,ts}')
    expect(Object.keys(files).sort()).toEqual([
      '../../src/doctypes/contact/list.js',
      '../../src/doctypes/contact/record.js',
      '../../src/doctypes/crm_deal/list.js',
      '../../src/doctypes/crm_deal/record.js',
      '../../src/doctypes/crm_lead/record.js',
      '../../src/doctypes/crm_organization/list.js',
      '../../src/doctypes/crm_organization/record.js',
      '../../src/doctypes/crm_task/record.js',
      '../../src/doctypes/fcrm_note/record.js',
    ])
  })
})
