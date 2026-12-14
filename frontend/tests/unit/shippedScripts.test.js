// Every script CRM ships, loaded and run through the record and list runtime:
// the bundled files in crm/crm_pages/doctypes. CRM ships no CRM Form Script rows; their
// work (products, forecasting, Create Quotation) is in the Lead and Deal files.
import { reactive } from 'vue'

// Form rows load alone; List and Kanban rows come with the list's controls
const listResources = {}
const controls = await vi.hoisted(async () =>
  (await import('../fixtures/listControls.js')).mockListControls(),
)
const call = vi.fn(async () => null)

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
    listResources[`${options.filters.dt}:${options.filters.view}`] = options
    return { loading: false, list: { promise: Promise.resolve() }, fetch() {} }
  },
  createResource: () => ({ fetch() {}, reload() {}, data: null }),
  createDocumentResource: (options) =>
    reactive({
      doc: { ...documents[options.doctype], name: options.name },
      originalDoc: null,
      save: { submit: vi.fn() },
    }),
  call: (...args) => call(...args),
  toast: { error: vi.fn(), success: vi.fn() },
  Avatar: {},
}))
vi.mock('@/stores/global', () => ({
  globalStore: () => ({ $dialog: vi.fn(), $socket: null, makeCall: vi.fn() }),
}))
// page scripts wait for the fields they may name
const doctypesMeta = vi.hoisted(() => {
  const fields = (...names) => ({
    fields: names.map((fieldname) => ({ fieldname })),
  })
  const products = {
    fieldname: 'products',
    fieldtype: 'Table',
    options: 'CRM Products',
  }
  const withProducts = (meta) => ({ fields: [...meta.fields, products] })
  return {
    'CRM Deal': withProducts(
      fields('status', 'deal_owner', 'organization', 'probability', 'total'),
    ),
    'CRM Lead': withProducts(fields('status', 'lead_owner', 'total')),
    'CRM Products': fields(
      'product_code',
      'product_name',
      'qty',
      'rate',
      'discount_percentage',
      'amount',
    ),
    'CRM Organization': fields('organization_name', 'address', 'website'),
    Contact: fields(
      'first_name',
      'email_id',
      'mobile_no',
      'company_name',
      'address',
    ),
    'CRM Task': fields('all_day', 'due_date'),
    'FCRM Note': fields('title'),
  }
})
vi.mock('@/stores/meta', () => ({
  getMeta: () => ({ doctypesMeta, doctypeMeta: { value: { fields: [] } } }),
}))
vi.mock('@/router', () => ({
  default: { push: vi.fn(), beforeEach() {}, afterEach() {}, onError() {} },
}))
vi.mock('@/utils/renderFieldLayoutDialog', () => ({
  renderFieldLayoutDialog: vi.fn(),
}))
vi.mock('@/composables/useAttachments', () => ({
  useAttachments: () => ({ trackOldFile() {}, processPendingDeletions() {} }),
}))
vi.mock('@/utils/dialogs', () => ({}))
vi.mock('@/composables/doctypeModal', () => ({ useDoctypeModal: () => ({}) }))
vi.mock('@/components/EnrichFromWebsite.vue', () => ({ default: {} }))
vi.mock('@/stores/statuses', () => {
  const statuses = { list: { promise: Promise.resolve() }, data: [] }
  return {
    statusesStore: () => ({ leadStatuses: statuses, dealStatuses: statuses }),
  }
})
// CRM Lead's record.js draws these; their imports are too slow for a test's 5s
vi.mock('@/components/Activities/EventsTab.vue', () => ({ default: {} }))
vi.mock('@/components/FollowUp/FollowUpQuickAction.vue', () => ({
  default: {},
}))
vi.mock('@/components/FollowUp/NextStepGlance.vue', () => ({ default: {} }))
vi.mock('@/components/FollowUp/NextStepSection.vue', () => ({ default: {} }))
vi.mock('@/components/FollowUp/followUpSheet', () => ({}))
vi.mock('@/composables/lostReason', () => ({}))
// CRM Deal's and CRM Lead's tabs and sections; WhatsApp's needs its app
vi.mock('@/components/Activities/WhatsAppTab.vue', () => ({ default: {} }))
vi.mock('@/components/Activities/QuotationsList.vue', () => ({ default: {} }))
vi.mock('@/components/Contacts/AddContactSheet.vue', () => ({ default: {} }))
vi.mock('@/components/Contacts/DealContactsPhone.vue', () => ({ default: {} }))
vi.mock('@/components/Contacts/DealContactsSection.vue', () => ({
  default: {},
}))
vi.mock('@/components/Modals/EventModal.vue', () => ({ default: {} }))
vi.mock('@/composables/dealContacts', () => ({
  getDealContactCommands: () => [],
  useDealContacts: () => ({}),
}))
const forecasting = vi.hoisted(() => ({ doc: { enable_forecasting: 0 } }))
vi.mock('@/stores/settings', () => ({
  getSettings: () => ({ _settings: forecasting, settings: { value: {} } }),
}))
const canCreateQuotations = vi.hoisted(() => ({ value: false }))
vi.mock('@/composables/erpnext', () => ({
  canViewQuotations: { value: false },
  canCreateQuotations,
}))

const documents = {
  'CRM Deal': {
    doctype: 'CRM Deal',
    status: 'Won',
    organization: 'Acme',
    products: [
      {
        idx: 1,
        name: 'P-1',
        doctype: 'CRM Products',
        parentfield: 'products',
        qty: 2,
        rate: 10,
        amount: 20,
        net_amount: 20,
      },
    ],
  },
  'CRM Lead': { doctype: 'CRM Lead', products: [] },
  'CRM Organization': { doctype: 'CRM Organization', website: 'acme.com' },
  Contact: {
    doctype: 'Contact',
    company_name: 'Acme',
    email_ids: [],
    phone_nos: [],
  },
  'CRM Task': {
    doctype: 'CRM Task',
    reference_doctype: 'CRM Deal',
    reference_docname: 'D-1',
  },
  'FCRM Note': {
    doctype: 'FCRM Note',
    reference_doctype: 'CRM Lead',
    reference_docname: 'L-1',
  },
}

// a doctype folder's doctype, as crm_call_log is CRM Call Log
const doctypeOf = (folder) =>
  folder
    .split('_')
    .map((word) =>
      ['crm', 'fcrm'].includes(word)
        ? word.toUpperCase()
        : word[0].toUpperCase() + word.slice(1),
    )
    .join(' ')

const { useDocument } = await import('@/data/document')
const { useListScript } = await import('@/data/listScript')
const { getHeaderItems } = await import('@/data/scriptSettings')

// `isStandard` null: a row cached before the list read `is_standard`
function loadRows(doctype, view, scripts = [], isStandard = 1) {
  const rows = scripts.map((script, i) => ({
    name: `${doctype}-${view}-${i}`,
    dt: doctype,
    view,
    script,
    ...(isStandard === null ? {} : { is_standard: isStandard }),
  }))
  if (view === 'Form') listResources[`${doctype}:${view}`]?.onSuccess(rows)
  else controls.answer(doctype, rows)
}

// a class script row as an app or a site may still have one
const classRow = (doctype) =>
  `class ${doctype.replace(/ /g, '')} { onLoad() {} }`

async function openRecord(doctype, name, rows = [], isStandard = 1) {
  const record = useDocument(doctype, name)
  loadRows(doctype, 'Form', rows, isStandard)
  await record.setupFormScript()
  return record
}

// as a grid deletes rows: its selection may be cleared before the hook runs
async function deleteRows(record, table, names) {
  const { doc } = record.document
  const selected = new Set(names)
  const removed = doc[table].filter((row) => selected.has(row.name))
  doc[table] = doc[table].filter((row) => !selected.has(row.name))
  const hook = record.triggerOnRowRemove(selected, doc[table], removed)
  selected.clear()
  await hook
}

beforeEach(() => call.mockReset().mockResolvedValue(null))

// first: a script warns once per session, so these tests open its rows before any other test
describe('deprecation warning for old-format scripts', () => {
  let warn
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => warn.mockRestore())

  const deprecations = () =>
    warn.mock.calls
      .map(([text]) => String(text))
      .filter((text) => text.includes('deprecated'))

  async function runListRows(doctype, scripts, isStandard) {
    const context = useListScript(doctype, reactive({}))
    loadRows(doctype, 'List', scripts, isStandard)
    await context.ready
  }

  it('is not logged for a standard class row', async () => {
    await openRecord('CRM Deal', 'D-standard-warning', [classRow('CRM Deal')])
    await openRecord('CRM Lead', 'L-standard-warning', [classRow('CRM Lead')])
    expect(deprecations()).toEqual([])
  })

  it('is not logged for the script files CRM bundles', async () => {
    for (const doctype of ['CRM Organization', 'Contact', 'CRM Task']) {
      await openRecord(doctype, `${doctype}-bundled-warning`)
    }
    for (const doctype of ['CRM Deal', 'CRM Organization', 'Contact']) {
      await runListRows(doctype, [])
    }
    expect(deprecations()).toEqual([])
  })

  // runs before the site row test, which warns for the same row names
  it('is not logged for a class row cached without is_standard', async () => {
    await openRecord(
      'CRM Deal',
      'D-cached-warning',
      [classRow('CRM Deal')],
      null,
    )
    await openRecord(
      'CRM Lead',
      'L-cached-warning',
      [classRow('CRM Lead')],
      null,
    )
    expect(deprecations()).toEqual([])
  })

  it('is logged once for a class script row of the site', async () => {
    const rows = [classRow('CRM Lead')]
    await openRecord('CRM Lead', 'L-site-warning-1', rows, 0)
    await openRecord('CRM Lead', 'L-site-warning-2', rows, 0)
    expect(deprecations()).toEqual([
      expect.stringContaining('"CRM Lead-Form-0" is a class script'),
    ])
  })

  it('is logged once for a class list script row, and not for a standard one', async () => {
    const script = (doctype) =>
      `class ${doctype.replace(/ /g, '')} { onLoad() {} }`
    await runListRows('CRM Call Log', [script('CRM Call Log')], 0)
    await runListRows('CRM Call Log', [script('CRM Call Log')], 0)
    await runListRows('FCRM Note', [script('FCRM Note')], 1)
    expect(deprecations()).toEqual([
      expect.stringContaining('"CRM Call Log-List-0" is a class script'),
    ])
  })

  it('is logged once for a setupForm row, and not for a standard one', async () => {
    const { setupCustomizations } = await import('@/utils')
    const row = (name, isStandard) => ({
      name,
      is_standard: isStandard,
      script: 'function setupForm() { return { actions: [] } }',
    })
    const cached = { name: 'Cached Form', script: row().script }
    await setupCustomizations(
      [row('Site Form', 0), row('CRM Form', 1), cached],
      {},
    )
    await setupCustomizations([row('Site Form', 0)], {})
    expect(deprecations()).toEqual([
      expect.stringContaining('"Site Form" is a setupForm script'),
    ])
  })

  it('is logged once for a setupList row of the site, from the loaded List rows', async () => {
    const { getScript, warnOldListScripts } = await import('@/data/script')
    const site = 'function setupList() { return {} }'
    const standard = 'function setupList() { return { actions: [] } }'
    const cached = 'function setupList() { return { statuses: [] } }'
    getScript('CRM Lead', 'List')
    controls.answer('CRM Lead', [
      { name: 'Site List', view: 'List', script: site, is_standard: 0 },
      { name: 'CRM List', view: 'List', script: standard, is_standard: 1 },
      { name: 'Cached List', view: 'List', script: cached },
    ])
    warnOldListScripts('CRM Lead', [site, standard, cached, 'class CRMLead {}'])
    warnOldListScripts('CRM Lead', site)
    expect(deprecations()).toEqual([
      expect.stringContaining('"Site List" is a setupList script'),
    ])
  })

  it('is logged once with the source when the List rows are not loaded, with no request', async () => {
    const { warnOldListScripts } = await import('@/data/script')
    const source = 'function setupList() { return { unloaded: 1 } }'
    expect(warnOldListScripts('CRM Product', source)).toBeUndefined()
    warnOldListScripts('CRM Product', [source])
    expect(controls.loads).not.toContain('CRM Product')
    expect(deprecations()).toEqual([
      expect.stringContaining(`"${source.slice(0, 40)}" is a setupList script`),
    ])
  })
})

describe('CRM Deal and CRM Lead files, in place of the old standard rows', () => {
  afterEach(() => {
    forecasting.doc.enable_forecasting = 0
    canCreateQuotations.value = false
  })

  it('keep row amounts and the total right on CRM Deal', async () => {
    const deal = await openRecord('CRM Deal', 'D-products')
    const row = deal.document.doc.products[0]
    await deal.triggerOnChange('qty', 3, row)
    expect(row.amount).toBe(30)
    expect(deal.document.doc.total).toBe(30)
  })

  it('set the total to 0 when the last product row goes', async () => {
    const deal = await openRecord('CRM Deal', 'D-remove')
    deal.document.doc.total = 20
    await deleteRows(deal, 'products', ['P-1'])
    expect(deal.document.doc.total).toBe(0)
  })

  it("set the new status's probability with forecasting on", async () => {
    forecasting.doc.enable_forecasting = 1
    call.mockResolvedValue({ probability: 70 })
    const deal = await openRecord('CRM Deal', 'D-forecast')
    await deal.triggerOnChange('status', 'Negotiation')
    expect(deal.document.doc.probability).toBe(70)
  })

  it('leave the probability alone with forecasting off', async () => {
    call.mockResolvedValue({ probability: 70 })
    const deal = await openRecord('CRM Deal', 'D-no-forecast')
    deal.document.doc.probability = 10
    await deal.triggerOnChange('status', 'Proposal')
    expect(deal.document.doc.probability).toBe(10)
  })

  it('add Create Quotation and View Customer to the deal header', async () => {
    canCreateQuotations.value = true
    call.mockImplementation(async (method) => {
      if (method === 'frappe.client.get_single_value') return 1
      if (String(method).endsWith('get_customer_link')) return 'https://e/c'
      return null
    })
    const deal = await openRecord('CRM Deal', 'D-quote')
    await vi.waitFor(() =>
      expect(getHeaderItems(deal.document).map((a) => a.label)).toEqual(
        expect.arrayContaining(['Create Quotation', 'View Customer']),
      ),
    )
  })

  it('load a record and a products controller each, from the file first', async () => {
    const fromFile = (record, slug) =>
      [
        ...record.getControllers(),
        ...record.getControllers({ doctype: 'CRM Products' }),
      ]
        .filter((c) => c._scriptName === `doctypes/${slug}/record`)
        .map((c) => c._className)
    const deal = await openRecord('CRM Deal', 'D-all')
    expect(fromFile(deal, 'crm_deal')).toEqual(['CRMDeal', 'CRMProducts'])
    expect(deal.getControllers()[0]._scriptName).toBe(
      'doctypes/crm_deal/record',
    )
    const lead = await openRecord('CRM Lead', 'L-products')
    expect(fromFile(lead, 'crm_lead')).toEqual(['CRMLead', 'CRMProducts'])
  })
})

describe('a class script remove hook', () => {
  it('gets the rows left in this.rows and the removed rows in this.removedRows', async () => {
    documents['Probe Deal'] = {
      doctype: 'Probe Deal',
      items: ['R-1', 'R-2', 'R-3'].map((name, i) => ({
        name,
        idx: i + 1,
        doctype: 'Probe Item',
        parentfield: 'items',
      })),
    }
    const record = useDocument('Probe Deal', 'PD-1')
    loadRows('Probe Deal', 'Form', [
      `class ProbeDeal {}
      class ProbeItem {
        items_remove() {
          this.call('probe', {
            rows: this.rows.map((row) => row.name),
            removedRows: this.removedRows.map((row) => row.name),
            selectedRows: this.selectedRows,
            currentRowIdx: this.currentRowIdx,
          })
        }
      }`,
    ])
    await record.setupFormScript()
    await deleteRows(record, 'items', ['R-2'])
    // the grid clears its selection first, so selectedRows is empty
    expect(call).toHaveBeenCalledWith('probe', {
      rows: ['R-1', 'R-3'],
      removedRows: ['R-2'],
      selectedRows: [],
      currentRowIdx: undefined,
    })
  })
})

describe('bundled record scripts', () => {
  it('CRM Organization sets its header, tabs and panel sections', async () => {
    const org = await openRecord('CRM Organization', 'Acme')
    expect(org.document.tabs.map((t) => t.label)).toEqual(['Deals', undefined])
    expect(org.document.tabs[1].condition()).toBe(false)
    expect(org.document.tabOrder).toEqual(['deals', 'contacts'])
    expect(org.document.panelSections[0].name).toBe('contacts')
    expect(org.document.actions[0].name).toBe('enrich')
  })

  it('Contact sets its quick action and tabs', async () => {
    documents.Contact.mobile_no = '+91 1'
    const { setEnabled } = await import('@/composables/telephony')
    setEnabled('twilio', true)
    const contact = await openRecord('Contact', 'Jane')
    expect(contact.document.quickActions[0].key).toBe('call')
    expect(contact.document.tabOrder).toEqual(['deals'])
    setEnabled('twilio', false)
  })

  it('CRM Lead and CRM Deal set their header, tabs, activity tabs and sections', async () => {
    const lead = await openRecord('CRM Lead', 'L-bundled')
    expect(lead.document.actions.map((a) => a.name)).toEqual([
      'enrich',
      'convert',
    ])
    expect(lead.document.activityTabs).toEqual(['calls', 'tasks', 'notes'])
    const deal = await openRecord('CRM Deal', 'D-bundled')
    expect(deal.document.tabs.map((t) => t.name)).toEqual(
      expect.arrayContaining(['events', 'whatsapp', 'quotations']),
    )
    expect(deal.document.panelSections.map((s) => s.name)).toContain(
      'contacts_section',
    )
  })

  it('CRM Task and FCRM Note add their Open action', async () => {
    const task = await openRecord('CRM Task', 'T-1')
    const note = await openRecord('FCRM Note', 'N-1')
    expect(task.document.actions[0].label).toBe('Open Deal')
    expect(note.document.actions[0].label).toBe('Open Lead')
    // the route the class scripts pushed
    const { default: router } = await import('@/router')
    await task.document.actions[0].onClick()
    expect(router.push).toHaveBeenLastCalledWith({
      name: 'Deal',
      params: { dealId: 'D-1' },
    })
    await note.document.actions[0].onClick()
    expect(router.push).toHaveBeenLastCalledWith({
      name: 'Lead',
      params: { leadId: 'L-1' },
    })
  })

  it('list each tab and panel section they add in their views.json, which the context reads', async () => {
    const { getDoctypeViews } = await import('@/pageFiles/views')
    const { getPageSchema } = await import('@/pageScripts/schema')
    const files = import.meta.glob(
      '../../../crm/crm_pages/doctypes/*/record.js',
    )
    for (const [path, load] of Object.entries(files)) {
      const folder = path.split('/').at(-2)
      const doctype = doctypeOf(folder)
      const { default: record } = await load()
      for (const key of ['tabs', 'panelSections']) {
        const builtin = getPageSchema(doctype).getBuiltinNames(key)
        const added = Object.keys(record[key] || {}).filter(
          (name) => !builtin.includes(name),
        )
        const listed = Object.keys(getDoctypeViews(doctype)[key] || {})
        expect(listed, `${folder} ${key}`).toEqual(added)
      }
    }
  })

  it('let a site script hide, relabel and move the tabs they add', async () => {
    const { problemLog } = await import('@/pageScripts/problems')
    const script = `export default {
      tabs: { whatsapp: { hidden: true }, events: { label: 'Meetings' } },
      order: { tabs: ['events'] },
    }`
    for (const doctype of ['CRM Lead', 'CRM Deal']) {
      const record = await openRecord(
        doctype,
        `${doctype}-app-tabs`,
        [script],
        0,
      )
      const { tabs, tabOrder } = record.document
      const tab = (name) => tabs.find((t) => t.name === name)
      expect(tab('events').label).toBe('Meetings')
      expect(tab('events').component).toBeDefined()
      expect(tab('whatsapp').condition()).toBe(false)
      expect(tabOrder[0]).toBe('events')
      expect(problemLog.list(`${doctype}-Form-0`)).toEqual([])
    }
  })

  it('let a site script hide and move the panel sections they add', async () => {
    const { problemLog } = await import('@/pageScripts/problems')
    // the Side Panel layout's sections, which a script naming a section the
    // schema does not list makes the page read
    call.mockImplementation(async (method) =>
      String(method).endsWith('get_sidepanel_sections')
        ? [{ name: 'contacts_section' }, { name: 'organization_section' }]
        : null,
    )
    const pages = {
      'CRM Lead': `export default {
        panelSections: { next_step: { hidden: true } },
        order: { panelSections: ['next_step'] },
      }`,
      'CRM Deal': `export default {
        panelSections: {
          next_step: { hidden: true },
          contacts_section: { opened: false },
        },
        order: { panelSections: ['contacts_section'] },
      }`,
    }
    for (const [doctype, script] of Object.entries(pages)) {
      const record = await openRecord(
        doctype,
        `${doctype}-app-sections`,
        [script],
        0,
      )
      const { panelSections, panelSectionOrder } = record.document
      const section = (name) => panelSections.find((s) => s.name === name)
      expect(section('next_step').condition).toBe(false)
      expect(section('next_step').component).toBeDefined()
      expect(panelSectionOrder[0]).toBe(
        doctype === 'CRM Lead' ? 'next_step' : 'contacts_section',
      )
      expect(problemLog.list(`${doctype}-Form-0`)).toEqual([])
    }
    const deal = await openRecord('CRM Deal', 'CRM Deal-app-sections')
    const contacts = deal.document.panelSections.find(
      (s) => s.name === 'contacts_section',
    )
    expect(contacts.opened).toBe(false)
    expect(contacts.component).toBeDefined()
    const bundled = problemLog
      .list()
      .filter((problem) => problem.script.startsWith('doctypes/'))
    expect(bundled).toEqual([])
  })

  it('let a site script hide, relabel and move the header and quick actions they add', async () => {
    const { problemLog } = await import('@/pageScripts/problems')
    const { getHeaderItems } = await import('@/data/scriptSettings')
    const lead = await openRecord(
      'CRM Lead',
      'CRM Lead-app-actions',
      [
        `export default {
          header: { convert: { label: 'Make deal' }, enrich: { hidden: true } },
          quickActions: { website: { hidden: true } },
          order: { quickActions: ['followUp'], header: ['convert'] },
        }`,
      ],
      0,
    )
    const leadHeader = getHeaderItems(lead.document)
    const convert = leadHeader.find((item) => item.name === 'convert')
    // the label merges over record.js's Convert, which keeps its run
    expect(convert).toMatchObject({ label: 'Make deal', primary: true })
    expect(convert.onClick).toBeTypeOf('function')
    expect(leadHeader.map((item) => item.name)).toEqual(['convert'])
    const website = lead.document.quickActions.find((a) => a.key === 'website')
    expect(website.condition).toBe(false)
    expect(lead.document.quickActions[0].key).toBe('followUp')
    expect(problemLog.list('CRM Lead-Form-0')).toEqual([])
    const plain = await openRecord('CRM Deal', 'CRM Deal-no-script')
    expect(getHeaderItems(plain.document).map((item) => item.name)).toEqual([
      'enrich',
    ])
    const deal = await openRecord(
      'CRM Deal',
      'CRM Deal-app-actions',
      [`export default { header: { enrich: { hidden: true } } }`],
      0,
    )
    expect(getHeaderItems(deal.document).map((item) => item.name)).toEqual([])
    expect(problemLog.list('CRM Deal-Form-0')).toEqual([])
  })

  it('report no page script problem for any bundled record file', async () => {
    const { problemLog } = await import('@/pageScripts/problems')
    const doctypes = ['CRM Lead', 'CRM Deal', 'Contact', 'CRM Organization']
    for (const doctype of [...doctypes, 'CRM Task', 'FCRM Note']) {
      await openRecord(doctype, `${doctype}-problems`)
    }
    const bundled = problemLog
      .list()
      .filter((problem) => problem.script.startsWith('doctypes/'))
    expect(bundled).toEqual([])
  })
})

describe('bundled list scripts', () => {
  async function runList(doctype) {
    const context = useListScript(doctype, reactive({}))
    loadRows(doctype, 'List')
    await context.ready
    return context
  }

  it('CRM Deal sets its create action', async () => {
    const [layer] = (await runList('CRM Deal')).create.actionLayers
    expect(layer.item.form).toMatchObject({ doctype: 'CRM Deal' })
  })

  it('CRM Organization formats its website column', async () => {
    const context = await runList('CRM Organization')
    expect(context.columns[0].fieldname).toBe('website')
  })

  it('Contact sets its column and create action', async () => {
    const context = await runList('Contact')
    expect(context.columns[0].fieldname).toBe('company_name')
    expect(context.create.actionLayers[0].item.form.doctype).toBe('Contact')
  })
})
