import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { itemNamed, runRecordScript } from '../fixtures/recordPageScript'

const assignees = { reload: vi.fn() }
vi.mock('@/data/document', () => ({
  useDocument: () => ({ assignees }),
}))
vi.mock('@/data/recordActivities', () => ({
  getRecordTasks: () => [],
  reloadRecordActivities: vi.fn(),
}))
const askLostReason = vi.fn()
vi.mock('@/composables/lostReason', () => ({ askLostReason }))
const showComponentDialog = vi.fn()
vi.mock('@/utils/componentDialogs', () => ({ showComponentDialog }))
vi.mock('@/components/FollowUp/followUpSheet', () => ({
  openFollowUpSheet: vi.fn(),
}))
vi.mock('@/composables/followUp', () => ({
  openFollowUpForm: vi.fn(),
  useAddFollowUp: () => ({ recordCreated: vi.fn() }),
}))
const callEnabled = ref(true)
vi.mock('@/composables/telephony', () => ({ callEnabled }))
const canViewQuotations = ref(false)
const canCreateQuotations = ref(false)
vi.mock('@/composables/erpnext', () => ({
  canViewQuotations,
  canCreateQuotations,
}))
const settings = { doc: { enable_forecasting: 1 } }
vi.mock('@/stores/settings', () => ({
  getSettings: () => ({ _settings: settings }),
}))
const dealContacts = {
  add: vi.fn(),
  create: vi.fn(),
  getPickerFilters: () => ({ name: ['not in', ['C1']] }),
}
const getDealContactCommands = vi.fn()
vi.mock('@/composables/dealContacts', () => ({
  getDealContactCommands,
  useDealContacts: () => dealContacts,
}))
const makeCall = vi.fn()
vi.mock('@/stores/global', () => ({ globalStore: () => ({ makeCall }) }))
const STATUS_TYPES = { Qualification: 'Open', Lost: 'Lost' }
vi.mock('@/stores/statuses', () => ({
  statusesStore: () => ({
    dealStatuses: {
      list: { promise: Promise.resolve() },
      data: Object.entries(STATUS_TYPES).map(([name, type]) => ({
        name,
        type,
      })),
    },
  }),
}))
vi.mock('@/utils', () => ({ openWebsite: vi.fn() }))
const doctypesMeta = vi.hoisted(() => ({}))
vi.mock('@/stores/meta', () => ({ getMeta: () => ({ doctypesMeta }) }))
const sections = { reload: vi.fn() }
const frappeRequest = vi.hoisted(() => vi.fn())
vi.mock('frappe-ui', () => ({
  getCachedResource: () => sections,
  frappeRequest,
  call: vi.fn(),
  toast: { error: vi.fn() },
}))
vi.mock('@/components/Activities/whatsAppTab', () => ({
  getWhatsAppTab: () => ({ label: 'WhatsApp', component: {} }),
}))
for (const file of [
  'Activities/EventsTab.vue',
  'Activities/QuotationsList.vue',
  'Contacts/AddContactSheet.vue',
  'Contacts/DealContactsPhone.vue',
  'Contacts/DealContactsSection.vue',
  'Modals/EventModal.vue',
  'FollowUp/FollowUpQuickAction.vue',
  'FollowUp/NextStepGlance.vue',
  'FollowUp/NextStepSection.vue',
  'EnrichFromWebsite.vue',
]) {
  vi.doMock(`@/components/${file}`, () => ({ default: { name: file } }))
}

const { default: deal } = await import('@pages/doctypes/crm_deal/record.js')

// the header actions the page shows: a hidden one stays in the layer as
// `condition: false`, which the merge leaves out
function shownActions(record) {
  return record.stores.value.actions.filter((a) => a.condition !== false)
}

function open(doc = {}, { isPhone = false, call } = {}) {
  return runRecordScript(deal, {
    doctype: 'CRM Deal',
    childClasses: { products: 'CRMProducts' },
    call,
    doc: {
      name: 'DEAL-1',
      status: 'Qualification',
      organization: 'Acme',
      contacts: [],
      ...doc,
    },
    isPhone,
  })
}

const section = (record, name) =>
  itemNamed(record.stores.value.panelSections, name)

beforeEach(() => {
  vi.clearAllMocks()
})

describe('CRM Deal record script', () => {
  it('is a page script with no problem', () => {
    expect(open().problems).toEqual([])
  })

  it('asks why on a Lost status, and puts the old one back on Cancel', async () => {
    const record = open()
    askLostReason.mockResolvedValue({ lost_reason: 'Price', lost_notes: '' })
    await record.change('status', 'Lost')
    expect(askLostReason).toHaveBeenCalled()
    expect(record.context.doc.lost_reason).toBe('Price')

    const cancelled = open()
    askLostReason.mockResolvedValue(null)
    await cancelled.change('status', 'Lost')
    expect(cancelled.context.doc.status).toBe('Qualification')
  })

  it('reloads the assignees after an owner change, nothing after a status change', async () => {
    const { controller } = open()
    await controller.onSave(['deal_owner'])
    expect(assignees.reload).toHaveBeenCalledTimes(1)

    await controller.onSave(['status', 'probability'])
    expect(assignees.reload).toHaveBeenCalledTimes(1)
    expect(sections.reload).not.toHaveBeenCalled()
  })

  it('shows the Lost Reason section on a Lost deal only', async () => {
    const record = open()
    const lostReason = () => section(record, 'lost_reason_section')
    expect(lostReason().shown).toBe(false)

    askLostReason.mockResolvedValue({ lost_reason: 'Price', lost_notes: '' })
    await record.change('status', 'Lost')
    expect(lostReason().shown).toBe(true)
  })

  it('has Enrich in the header on a desktop only, and no main action', () => {
    expect(shownActions(open())).toEqual([
      expect.objectContaining({ name: 'enrich' }),
    ])
    expect(shownActions(open({}, { isPhone: true }))).toEqual([])
  })

  it("calls the primary contact's mobile, copied onto the deal", async () => {
    const call = itemNamed(
      open({ mobile_no: '+91 1' }).stores.value.quickActions,
      'call',
    )
    await call.run()
    expect(makeCall).toHaveBeenCalledWith('+91 1')

    // a hidden action stays in the store, off, so the Arrange page lists it
    const quickActions = open().stores.value.quickActions
    expect(itemNamed(quickActions, 'call').condition).toBe(false)
  })

  it('hides Call and Website when the server masks the number and the site', () => {
    const doc = { mobile_no: '+91XXXXXX', website: 'XXXXXXXX' }
    doctypesMeta['CRM Deal'] = { masked_fields: ['mobile_no', 'website'] }
    try {
      const quickActions = open(doc).stores.value.quickActions
      expect(itemNamed(quickActions, 'call').condition).toBe(false)
      expect(itemNamed(quickActions, 'website').condition).toBe(false)
    } finally {
      delete doctypesMeta['CRM Deal']
    }
    const quickActions = open(doc).stores.value.quickActions
    expect(itemNamed(quickActions, 'website').condition).toBe(true)
  })

  it('follows up with the organization, else the primary contact, else the deal', () => {
    const title = (doc) =>
      itemNamed(open(doc).stores.value.quickActions, 'followUp').props.title
    const contacts = [
      { full_name: 'Rahul', is_primary: 0 },
      { full_name: 'Priya', is_primary: 1 },
    ]
    expect(title({})).toBe('Follow up with Acme')
    expect(title({ organization: '', contacts })).toBe('Follow up with Priya')
    expect(title({ organization: '' })).toBe('Follow up with DEAL-1')
  })

  it('orders the side panel: SLA, next step, then contacts', () => {
    expect(open().stores.value.panelSectionOrder).toEqual([
      'sla',
      'next_step',
      'contacts_section',
    ])
    expect(open({}, { isPhone: true }).stores.value.panelSectionOrder).toEqual([
      'sla',
      'next_step',
    ])
  })

  it('draws the contacts in place of the layout section, a tab on a phone', () => {
    const desktop = section(open(), 'contacts_section')
    expect(desktop).toMatchObject({
      label: '',
      title: 'Contacts',
      component: { name: 'Contacts/DealContactsSection.vue' },
    })
    expect(desktop.phone).toBeUndefined()

    const phone = open(
      { contacts: [{ contact: 'C1' }, { contact: 'C2' }] },
      { isPhone: true },
    )
    const tab = section(phone, 'contacts_section')
    expect(tab.component).toEqual({ name: 'Contacts/DealContactsPhone.vue' })
    expect(tab.count).toBe(2)
    expect(phone.stores.value.tabOrder.slice(0, 2)).toEqual([
      'activity',
      'contacts_section',
    ])
    // the count follows the record
    phone.context.doc.contacts.push({ contact: 'C3' })
    expect(section(phone, 'contacts_section').count).toBe(3)
  })

  it("adds a contact from the tab's +, people at the organization first", () => {
    const { action } = section(open(), 'contacts_section')
    expect(action.label).toBe('Add contact')
    action.run()
    const [[sheet, props]] = showComponentDialog.mock.calls
    expect(sheet).toEqual({ name: 'Contacts/AddContactSheet.vue' })
    expect(props.groups.map((group) => group.label)).toEqual([
      'Contacts at Acme',
      'Other contacts',
    ])
    expect(props.filters).toEqual({ name: ['not in', ['C1']] })

    props.onPick('C9')
    expect(dealContacts.add).toHaveBeenCalledWith('C9')
    props.onCreate('Neha')
    expect(dealContacts.create).toHaveBeenCalledWith('Neha', 'Acme')
  })

  it('has Events, WhatsApp and, for ERPNext users, Quotations tabs', () => {
    const { stores } = open()
    expect(stores.value.tabs.map((tab) => tab.name)).toEqual([
      'events',
      'whatsapp',
      'quotations',
    ])
    const quotations = () => itemNamed(stores.value.tabs, 'quotations')
    expect(quotations().props).toEqual({ deal: 'DEAL-1' })
    expect(quotations().condition()).toBe(false)
    canViewQuotations.value = true
    expect(quotations().condition).toBeUndefined()
    canViewQuotations.value = false
    expect(stores.value.activityTabs).toEqual(['calls', 'tasks', 'notes'])
  })

  it('passes its palette commands through as functions', () => {
    const { stores } = open()
    expect(section(open(), 'contacts_section').commands).toBe(
      getDealContactCommands,
    )
    expect(typeof stores.value.actions[0].commands).toBe('function')
  })
})

// the server's answer to each method, by its last part; an Error throws
function serverCall(answers) {
  return vi.fn(async (method) => {
    const answer = answers[method.split('.').pop()]
    if (answer instanceof Error) throw answer
    return answer
  })
}

const headerLabels = (record) =>
  shownActions(record).map((action) => action.label)

describe('CRM Deal products', () => {
  const product = (values) => ({ idx: 1, qty: 1, rate: 0, ...values })

  it("fills a picked product's name and rate, priced for the deal", async () => {
    frappeRequest.mockResolvedValueOnce({ product_name: 'Widget', rate: 40 })
    const record = open({ products: [product({ qty: 2 })] })
    const [row] = record.context.doc.products
    await record.changeRow('products', row, 'product_code', 'W-1')
    expect(frappeRequest).toHaveBeenCalledWith({
      url: '/api/method/crm.api.deal.get_product_rate_details',
      method: 'GET',
      params: { product_code: 'W-1', deal: 'DEAL-1' },
    })
    expect(row).toMatchObject({ product_name: 'Widget', rate: 40, amount: 80 })
    expect(record.context.doc.total).toBe(80)
  })

  it('keeps the later pick when an earlier reply comes last', async () => {
    frappeRequest.mockResolvedValueOnce({ product_name: 'Old', rate: 5 })
    const record = open({ products: [product()] })
    const [row] = record.context.doc.products
    const reply = record.changeRow('products', row, 'product_code', 'OLD')
    row.product_code = 'NEW'
    await reply
    expect(row.product_name).toBeUndefined()
  })

  it('sets amounts, discount, total and net total from qty, rate and discount', async () => {
    const record = open({
      products: [
        product({ rate: 10 }),
        product({ idx: 2, rate: 50, amount: 50, net_amount: 50 }),
      ],
    })
    const [first] = record.context.doc.products
    await record.changeRow('products', first, 'qty', 3)
    await record.changeRow('products', first, 'discount_percentage', 10)
    expect(first).toMatchObject({
      amount: 30,
      discount_amount: 3,
      net_amount: 27,
    })
    expect(record.context.doc).toMatchObject({ total: 80, net_total: 77 })

    await record.changeRow('products', first, 'rate', 20)
    expect(record.context.doc).toMatchObject({ total: 110, net_total: 104 })
  })

  it('counts an added row and drops a removed one from the totals', async () => {
    const record = open({ products: [] })
    await record.addRow('products', product({ qty: 2, rate: 15 }))
    expect(record.context.doc).toMatchObject({ total: 30, net_total: 30 })

    await record.removeRow('products', record.context.doc.products[0])
    expect(record.context.doc).toMatchObject({ total: 0, net_total: 0 })
  })
})

describe('CRM Deal forecasting', () => {
  const statusCall = () => serverCall({ get_value: { probability: 70 } })

  beforeEach(() => (settings.doc.enable_forecasting = 1))

  it("sets the new status's probability with forecasting on", async () => {
    const call = statusCall()
    const record = open({ probability: 10 }, { call })
    await record.change('status', 'Negotiation')
    expect(call).toHaveBeenCalledWith('frappe.client.get_value', {
      doctype: 'CRM Deal Status',
      fieldname: 'probability',
      filters: { name: 'Negotiation' },
    })
    expect(record.context.doc.probability).toBe(70)
  })

  it('leaves the probability alone with forecasting off', async () => {
    settings.doc.enable_forecasting = 0
    const call = statusCall()
    const record = open({ probability: 10 }, { call })
    await record.change('status', 'Negotiation')
    expect(call).not.toHaveBeenCalled()
    expect(record.context.doc.probability).toBe(10)
  })

  it('leaves the probability alone when a Lost status is cancelled', async () => {
    askLostReason.mockResolvedValue(null)
    const call = statusCall()
    const record = open({ probability: 10 }, { call })
    await record.change('status', 'Lost')
    expect(record.context.doc).toMatchObject({
      status: 'Qualification',
      probability: 10,
    })
    expect(call).not.toHaveBeenCalled()
  })

  it('keeps the probability when the status has none to give', async () => {
    const record = open({ probability: 10 }, { call: serverCall({}) })
    await record.change('status', 'Negotiation')
    expect(record.context.doc.probability).toBe(10)
  })
})

describe('CRM Deal ERPNext header items', () => {
  const customerUrl = 'https://erp.example.com/app/customer/C-1'

  beforeEach(() => (canCreateQuotations.value = false))

  it('shows Create Quotation to users who may create quotations, never on a new deal', () => {
    expect(headerLabels(open())).not.toContain('Create Quotation')
    canCreateQuotations.value = true
    expect(headerLabels(open())).toContain('Create Quotation')
    expect(headerLabels(open({ name: undefined }))).not.toContain(
      'Create Quotation',
    )
  })

  it('shows View Customer once ERPNext gives the link, and opens it', async () => {
    const call = serverCall({
      get_single_value: 1,
      get_customer_link: customerUrl,
    })
    const record = open({}, { call })
    expect(headerLabels(record)).not.toContain('View Customer')
    await record.controller.onLoad()
    const viewCustomer = itemNamed(record.stores.value.actions, 'view_customer')
    expect(viewCustomer.label).toBe('View Customer')
    await viewCustomer.onClick()
    expect(record.host.openUrl).toHaveBeenCalledWith(customerUrl)
  })

  it('asks for no customer link with the integration off', async () => {
    const call = serverCall({
      get_single_value: 0,
      get_customer_link: customerUrl,
    })
    const record = open({}, { call })
    await record.controller.onLoad()
    expect(call).toHaveBeenCalledTimes(1)
    expect(headerLabels(record)).not.toContain('View Customer')
  })

  it('keeps Create Quotation when the customer link fails', async () => {
    canCreateQuotations.value = true
    const failure = Object.assign(new Error('down'), { messages: ['ERP down'] })
    const call = serverCall({ get_single_value: 1, get_customer_link: failure })
    const record = open({}, { call })
    await record.controller.onLoad()
    expect(record.host.toast.error).toHaveBeenCalledWith('ERP down')
    expect(headerLabels(record)).toContain('Create Quotation')
    expect(headerLabels(record)).not.toContain('View Customer')
  })

  it('keeps View Customer when the quotation gate fails', async () => {
    const call = serverCall({
      get_single_value: 1,
      get_customer_link: customerUrl,
    })
    const record = open({}, { call })
    await record.controller.onLoad()
    // a failed can_create_quotations leaves canCreateQuotations false
    expect(headerLabels(record)).toContain('View Customer')
    expect(headerLabels(record)).not.toContain('Create Quotation')
  })

  it('opens the quotation ERPNext makes, or says it could not', async () => {
    canCreateQuotations.value = true
    const quoteUrl = 'https://erp.example.com/app/quotation/Q-1'
    const call = serverCall({ get_quotation_url: quoteUrl })
    const record = open({}, { call })
    const createQuotation = () =>
      itemNamed(record.stores.value.actions, 'create_quotation').onClick()
    await createQuotation()
    expect(call).toHaveBeenCalledWith(
      'crm.api.integrations.erpnext.get_quotation_url',
      { crm_deal: 'DEAL-1', organization: 'Acme' },
    )
    expect(record.host.openUrl).toHaveBeenCalledWith(quoteUrl)

    call.mockResolvedValue('')
    await createQuotation()
    expect(record.host.toast.error).toHaveBeenCalledWith(
      'Error while creating quotation in ERPNext',
    )
  })
})
