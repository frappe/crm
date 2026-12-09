// Every script CRM ships, loaded and run through the record and list runtime:
// the bundled files in src/doctypes and the standard CRM Form Script rows whose
// source lives in Python. Existing sites run these, so they must keep working.
import fs from 'node:fs'
import path from 'node:path'
import { reactive } from 'vue'

const listResources = {}
const call = vi.fn(async () => null)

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
      'discount_amount',
      'net_amount',
    ),
    'CRM Organization': fields('organization_name', 'address', 'website'),
    Contact: fields('email_id', 'mobile_no', 'company_name', 'address'),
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
vi.mock('@/components/Modals/DealModal.vue', () => ({ default: {} }))
vi.mock('@/components/Modals/ContactModal.vue', () => ({ default: {} }))
// CRM Lead's record.js draws these; their imports are too slow for a test's 5s
vi.mock('@/components/Modals/ConvertToDealModal.vue', () => ({ default: {} }))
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
vi.mock('@/components/Modals/ConvertToDealSheet.vue', () => ({ default: {} }))
vi.mock('@/components/Modals/EventModal.vue', () => ({ default: {} }))
vi.mock('@/composables/dealContacts', () => ({
  getDealContactCommands: () => [],
  useDealContacts: () => ({}),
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

const { useDocument } = await import('@/data/document')
const { useListScript } = await import('@/data/listScript')
const { getHeaderItems } = await import('@/data/scriptSettings')

const STANDARD_ROWS_FOLDER = path.resolve(
  import.meta.dirname,
  '../../../crm/page_scripts/standard_rows',
)

/** The text of a standard row, as `crm/page_scripts/standard.py` writes it. */
function readStandardRow(file) {
  return fs.readFileSync(path.join(STANDARD_ROWS_FOLDER, file), 'utf8')
}

const STANDARD_ROWS = {
  'CRM Deal': [
    readStandardRow('product_details.js'),
    readStandardRow('forecasting.js'),
    readStandardRow('create_quotation.js'),
  ],
  'CRM Lead': [readStandardRow('product_details.js')],
}

// a site's own rows, in the old class format
const CLASS_ROWS = {
  'CRM Deal': ['class CRMDeal { onLoad() {} }'],
  'CRM Lead': ['class CRMLead { onLoad() {} }'],
}

// `isStandard` null: a row cached before the list read `is_standard`
function loadRows(doctype, view, scripts = [], isStandard = 1) {
  listResources[`${doctype}:${view}`]?.onSuccess(
    scripts.map((script, i) => ({
      name: `${doctype}-${view}-${i}`,
      dt: doctype,
      view,
      script,
      ...(isStandard === null ? {} : { is_standard: isStandard }),
    })),
  )
}

async function openRecord(
  doctype,
  name,
  isStandard = 1,
  scripts = STANDARD_ROWS[doctype],
) {
  const record = useDocument(doctype, name)
  loadRows(doctype, 'Form', scripts, isStandard)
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

  it('is not logged for the standard rows CRM ships', async () => {
    await openRecord('CRM Deal', 'D-standard-warning')
    await openRecord('CRM Lead', 'L-standard-warning')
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
    for (const [doctype, scripts] of Object.entries(CLASS_ROWS)) {
      await openRecord(doctype, `${doctype}-cached-warning`, null, scripts)
    }
    expect(deprecations()).toEqual([])
  })

  it('is logged once for a class script row of the site', async () => {
    const scripts = CLASS_ROWS['CRM Lead']
    await openRecord('CRM Lead', 'L-site-warning-1', 0, scripts)
    await openRecord('CRM Lead', 'L-site-warning-2', 0, scripts)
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
    listResources['CRM Lead:List'].onSuccess([
      { name: 'Site List', script: site, is_standard: 0 },
      { name: 'CRM List', script: standard, is_standard: 1 },
      { name: 'Cached List', script: cached },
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
    expect(listResources['CRM Product:List']).toBeUndefined()
    expect(deprecations()).toEqual([
      expect.stringContaining(`"${source.slice(0, 40)}" is a setupList script`),
    ])
  })
})

describe('standard CRM Form Script rows', () => {
  const PRODUCT_RATE =
    'crm.fcrm.doctype.crm_products.crm_products.get_product_rate_details'

  function mockErpnext({ canQuote = true, customerUrl = '' } = {}) {
    call.mockImplementation(async (method = '') => {
      if (method === 'frappe.client.get_single_value') return 1
      if (method.endsWith('can_create_quotations')) return canQuote
      if (method.endsWith('get_customer_link')) {
        if (customerUrl instanceof Error) throw customerUrl
        return customerUrl
      }
      return null
    })
  }

  async function headerLabels(record, label) {
    await vi.waitFor(() =>
      expect(getHeaderItems(record.document).map((a) => a.label)).toContain(
        label,
      ),
    )
    return getHeaderItems(record.document)
  }

  it('Product Details for CRM Deal keeps row amounts and the total right', async () => {
    const deal = await openRecord('CRM Deal', 'D-products')
    const row = deal.document.doc.products[0]
    await deal.triggerOnChange('qty', 3, row)
    expect(row.amount).toBe(30)
    expect(deal.document.doc.total).toBe(30)
    await deal.triggerOnChange('discount_percentage', 10, row)
    expect([row.discount_amount, row.net_amount]).toEqual([3, 27])
    expect([deal.document.doc.total, deal.document.doc.net_total]).toEqual([
      30, 27,
    ])
  })

  it('Product Details for CRM Deal sets the total to 0 when the last row goes', async () => {
    const deal = await openRecord('CRM Deal', 'D-remove')
    deal.document.doc.total = 20
    await deleteRows(deal, 'products', ['P-1'])
    expect(deal.document.doc.total).toBe(0)
  })

  it('Product Details for CRM Lead fills a picked product and its amount', async () => {
    call.mockResolvedValue({ product_name: 'Widget', rate: 5 })
    const lead = await openRecord('CRM Lead', 'L-products')
    const row = { idx: 1, name: 'P-2', doctype: 'CRM Products' }
    Object.assign(row, { parentfield: 'products', qty: 2 })
    lead.document.doc.products = [row]
    await lead.triggerOnRowAdd(row)
    await lead.triggerOnChange('product_code', 'W-1', row)
    expect(call).toHaveBeenCalledWith(PRODUCT_RATE, {
      product_code: 'W-1',
      deal: null,
    })
    expect([row.product_name, row.rate, row.amount]).toEqual(['Widget', 5, 10])
    expect(lead.document.doc.net_total).toBe(10)
  })

  it('Forecasting sets the probability of the new status', async () => {
    call.mockResolvedValue({ probability: 70 })
    const deal = await openRecord('CRM Deal', 'D-forecast')
    await deal.triggerOnChange('status', 'Negotiation')
    expect(deal.document.doc.probability).toBe(70)
  })

  it('Create Quotation adds its header action when ERPNext allows it', async () => {
    mockErpnext()
    const deal = await openRecord('CRM Deal', 'D-quote')
    const labels = (await headerLabels(deal, 'Create Quotation')).map(
      (a) => a.label,
    )
    expect(labels).not.toContain('View Customer')
  })

  it('View Customer opens the customer, and shows when quotations are not allowed', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    mockErpnext({ canQuote: false, customerUrl: 'https://erp.test/c/1' })
    const deal = await openRecord('CRM Deal', 'D-customer')
    const items = await headerLabels(deal, 'View Customer')
    expect(items.map((a) => a.label)).not.toContain('Create Quotation')
    await items.find((a) => a.label === 'View Customer').onClick()
    expect(open).toHaveBeenCalledWith(
      'https://erp.test/c/1',
      '_blank',
      'noopener',
    )
    open.mockRestore()
  })

  it('Create Quotation still shows when the customer link fails', async () => {
    mockErpnext({ customerUrl: new Error('ERPNext is down') })
    const deal = await openRecord('CRM Deal', 'D-customer-error')
    await headerLabels(deal, 'Create Quotation')
  })

  it('the CRM Deal rows load after the bundled file, with no problem', async () => {
    const { problemLog } = await import('@/pageScripts/problems')
    const deal = await openRecord('CRM Deal', 'D-all')
    const names = deal.getControllers().map((c) => c._scriptName)
    expect([...new Set(names)]).toEqual([
      'doctypes/crm_deal/record',
      'CRM Deal-Form-0',
      'CRM Deal-Form-1',
      'CRM Deal-Form-2',
    ])
    const rows = problemLog
      .list()
      .filter((problem) => problem.script.startsWith('CRM Deal-Form-'))
    expect(rows).toEqual([])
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

  it('CRM Deal sets its create dialog', async () => {
    expect((await runList('CRM Deal')).create.component).toBeTruthy()
  })

  it('CRM Organization formats its website column', async () => {
    const context = await runList('CRM Organization')
    expect(context.columns[0].fieldname).toBe('website')
  })

  it('Contact sets its column and create dialog', async () => {
    const context = await runList('Contact')
    expect(context.columns[0].fieldname).toBe('company_name')
    expect(context.create.component).toBeTruthy()
  })
})
