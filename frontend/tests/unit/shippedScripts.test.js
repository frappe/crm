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
vi.mock('@/stores/meta', () => ({
  getMeta: () => ({ doctypesMeta: {}, doctypeMeta: { value: { fields: [] } } }),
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
vi.mock('@/stores/statuses', () => ({ statusesStore: () => ({}) }))
vi.mock('@/components/Modals/DealModal.vue', () => ({ default: {} }))
vi.mock('@/components/Modals/ContactModal.vue', () => ({ default: {} }))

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

const DOCTYPE_FOLDER = path.resolve(
  import.meta.dirname,
  '../../../crm/fcrm/doctype',
)

/** The first triple-quoted string inside `def <name>` of a Python file. */
function readPythonScript(file, name) {
  const source = fs.readFileSync(path.join(DOCTYPE_FOLDER, file), 'utf8')
  const body = source.slice(source.indexOf(`def ${name}(`))
  const match = body.match(/"""([\s\S]*?)"""/)
  if (!match) throw new Error(`No script in ${file} ${name}`)
  return match[1]
}

// get_product_details_script prefixes the class of the doctype it is for
function productDetailsScript(doctype) {
  const body = readPythonScript(
    'crm_products/crm_products.py',
    'get_product_details_script',
  )
  return `class ${doctype.replace(/ /g, '')} {${body}`
}

const STANDARD_ROWS = {
  'CRM Deal': [
    productDetailsScript('CRM Deal'),
    readPythonScript(
      'fcrm_settings/fcrm_settings.py',
      'get_forecasting_script',
    ),
    readPythonScript(
      'erpnext_crm_settings/erpnext_crm_settings.py',
      'get_crm_form_script',
    ),
  ],
  'CRM Lead': [productDetailsScript('CRM Lead')],
}

function loadRows(doctype, view, scripts = [], isStandard = 1) {
  listResources[`${doctype}:${view}`]?.onSuccess(
    scripts.map((script, i) => ({
      name: `${doctype}-${view}-${i}`,
      dt: doctype,
      view,
      script,
      is_standard: isStandard,
    })),
  )
}

async function openRecord(doctype, name, isStandard = 1) {
  const record = useDocument(doctype, name)
  loadRows(doctype, 'Form', STANDARD_ROWS[doctype], isStandard)
  await record.setupFormScript()
  return record
}

function classNames(record) {
  return Object.values(record.getControllers()).map((c) => c._className)
}

// as Grid.vue deletes rows: it clears its selection before the hook runs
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

describe('standard CRM Form Script rows', () => {
  it('Product Details for CRM Deal keeps row amounts and the total right', async () => {
    const deal = await openRecord('CRM Deal', 'D-products')
    const row = deal.document.doc.products[0]
    await deal.triggerOnChange('qty', 3, row)
    expect(row.amount).toBe(30)
    expect(deal.document.doc.total).toBe(30)
  })

  it('Product Details for CRM Deal sets the total to 0 when the last row goes', async () => {
    const deal = await openRecord('CRM Deal', 'D-remove')
    deal.document.doc.total = 20
    await deleteRows(deal, 'products', ['P-1'])
    expect(deal.document.doc.total).toBe(0)
  })

  it('Forecasting sets the probability of the new status', async () => {
    call.mockResolvedValue({ probability: 70 })
    const deal = await openRecord('CRM Deal', 'D-forecast')
    await deal.triggerOnChange('status', 'Negotiation')
    expect(deal.document.doc.probability).toBe(70)
  })

  it('Create Quotation adds its header action when ERPNext allows it', async () => {
    call.mockImplementation(async (method) => {
      if (method === 'frappe.client.get_single_value') return 1
      if (String(method).endsWith('can_create_quotations')) return true
      return null
    })
    const deal = await openRecord('CRM Deal', 'D-quote')
    await vi.waitFor(() =>
      expect(deal.document.actions.map((a) => a.label)).toContain(
        'Create Quotation',
      ),
    )
  })

  it('all three CRM Deal rows load as CRMDeal controllers', async () => {
    const deal = await openRecord('CRM Deal', 'D-all')
    expect(classNames(deal)).toEqual(['CRMDeal', 'CRMDeal', 'CRMDeal'])
  })

  it('Product Details for CRM Lead loads', async () => {
    const lead = await openRecord('CRM Lead', 'L-products')
    expect(classNames(lead)).toEqual(['CRMLead'])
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
    expect(org.document.tabs.map((t) => t.name)).toEqual([
      'Deals',
      'Connections',
    ])
    expect(org.document.tabOrder).toEqual(['deals', 'contacts'])
    expect(org.document.panelSections[0].name).toBe('contacts')
    expect(org.document.actions[0].name).toBe('enrich')
  })

  it('Contact sets its quick action and tabs', async () => {
    const contact = await openRecord('Contact', 'Jane')
    expect(contact.document.quickActions[0].key).toBe('call')
    expect(contact.document.tabOrder).toEqual(['deals'])
  })

  it('CRM Task and FCRM Note add their Open action', async () => {
    const task = await openRecord('CRM Task', 'T-1')
    const note = await openRecord('FCRM Note', 'N-1')
    expect(task.document.actions[0].label).toBe('Open Deal')
    expect(note.document.actions[0].label).toBe('Open Lead')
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
