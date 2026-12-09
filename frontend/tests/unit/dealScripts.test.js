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
vi.mock('@/composables/erpnext', () => ({ canViewQuotations }))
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
const sections = { reload: vi.fn() }
vi.mock('frappe-ui', () => ({
  getCachedResource: () => sections,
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

const { default: deal } = await import('@/doctypes/crm_deal/record.js')

function open(doc = {}, { isPhone = false } = {}) {
  return runRecordScript(deal, {
    doctype: 'CRM Deal',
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

  it('reloads the assignees after an owner change, the panel after a status change', async () => {
    const { controller } = open()
    await controller.onSave(['deal_owner'])
    expect(assignees.reload).toHaveBeenCalledTimes(1)
    expect(sections.reload).not.toHaveBeenCalled()

    await controller.onSave(['status', 'probability'])
    expect(sections.reload).toHaveBeenCalledTimes(1)
    expect(assignees.reload).toHaveBeenCalledTimes(1)
  })

  it('has Enrich in the header on a desktop only, and no main action', () => {
    expect(open().stores.value.actions).toEqual([
      expect.objectContaining({ name: 'enrich' }),
    ])
    expect(open({}, { isPhone: true }).stores.value.actions).toEqual([])
  })

  it("calls the primary contact's mobile, copied onto the deal", async () => {
    const call = itemNamed(
      open({ mobile_no: '+91 1' }).stores.value.quickActions,
      'call',
    )
    await call.run()
    expect(makeCall).toHaveBeenCalledWith('+91 1')

    const quickActions = open().stores.value.quickActions
    expect(itemNamed(quickActions, 'call')).toBeUndefined()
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

  it('orders the side panel: next step, SLA, then contacts; a phone leads with SLA', () => {
    expect(open().stores.value.panelSectionOrder).toEqual([
      'next_step',
      'sla',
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
