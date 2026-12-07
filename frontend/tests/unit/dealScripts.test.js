import { describe, it, expect, vi, beforeEach } from 'vitest'
import { reactive, ref } from 'vue'

const assignees = { reload: vi.fn() }
vi.mock('@/data/document', () => ({
  useDocument: () => ({ assignees }),
}))
let tasks = []
vi.mock('@/data/recordActivities', () => ({
  getRecordTasks: () => tasks,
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
vi.mock('frappe-ui', () => ({ getCachedResource: () => sections }))
vi.mock('@/components/Activities/whatsAppTab', () => ({
  getWhatsAppTab: () => ({ name: 'WhatsApp' }),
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

const { CRMDeal } = await import('@/doctypes/crm_deal/record.js')

function record(doc = {}, { isPhone = false } = {}) {
  const controller = new CRMDeal()
  controller.doc = {
    name: 'DEAL-1',
    status: 'Qualification',
    organization: 'Acme',
    contacts: [],
    ...doc,
  }
  controller.isPhone = ref(isPhone)
  return controller
}

function rendered(controller) {
  // the settings land on the reactive page context, as the script runtime binds them
  const context = reactive({})
  for (const name of [
    'header',
    'quickActions',
    'tabs',
    'tabOrder',
    'activityTabs',
    'panelSections',
    'panelSectionOrder',
  ]) {
    Object.defineProperty(controller, name, {
      get: () => context[name],
      set: (value) => (context[name] = value),
    })
  }
  controller.onRender()
  return context
}

const section = (context, name) =>
  context.panelSections.find((item) => item.name === name)

beforeEach(() => {
  vi.clearAllMocks()
  tasks = []
})

describe('CRM Deal record script', () => {
  it('asks why on a Lost status, and puts the old one back on Cancel', async () => {
    const controller = record()
    askLostReason.mockResolvedValue({ lost_reason: 'Price', lost_notes: '' })
    controller.value = 'Lost'
    controller.oldValue = 'Qualification'
    controller.doc.status = 'Lost'
    await controller.status()
    expect(askLostReason).toHaveBeenCalledWith('CRM Deal')
    expect(controller.doc.lost_reason).toBe('Price')

    const cancelled = record({ status: 'Lost' })
    askLostReason.mockResolvedValue(null)
    cancelled.value = 'Lost'
    cancelled.oldValue = 'Qualification'
    await cancelled.status()
    expect(cancelled.doc.status).toBe('Qualification')
  })

  it('reloads the assignees after an owner change, the panel after a status change', async () => {
    const controller = record()
    controller.deal_owner()
    controller.onSave()
    expect(assignees.reload).toHaveBeenCalledTimes(1)
    expect(sections.reload).not.toHaveBeenCalled()

    controller.value = 'Qualification'
    await controller.status()
    controller.onSave()
    controller.onSave()
    expect(sections.reload).toHaveBeenCalledTimes(1)
  })

  it('has Enrich in the header on a desktop only, and no main action', () => {
    expect(rendered(record()).header).toEqual([
      expect.objectContaining({ name: 'enrich' }),
    ])
    const phone = rendered(record({}, { isPhone: true }))
    expect(phone.header.filter(Boolean)).toEqual([])
  })

  it("calls the primary contact's mobile, copied onto the deal", () => {
    const call = rendered(record({ mobile_no: '+91 1' })).quickActions.find(
      (action) => action.key === 'call',
    )
    expect(call.condition()).toBe(true)
    call.run()
    expect(makeCall).toHaveBeenCalledWith('+91 1')

    const noMobile = rendered(record()).quickActions.find(
      (action) => action.key === 'call',
    )
    expect(noMobile.condition()).toBe(false)
  })

  it('follows up with the organization, else the primary contact, else the deal', () => {
    const contacts = [
      { full_name: 'Rahul', is_primary: 0 },
      { full_name: 'Priya', is_primary: 1 },
    ]
    expect(record().getFollowUpTitle()).toBe('Follow up with Acme')
    expect(record({ organization: '', contacts }).getFollowUpTitle()).toBe(
      'Follow up with Priya',
    )
    expect(record({ organization: '' }).getFollowUpTitle()).toBe(
      'Follow up with DEAL-1',
    )
  })

  it('orders the side panel: next step, SLA, then contacts; a phone leads with SLA', () => {
    expect(rendered(record()).panelSectionOrder).toEqual([
      'next_step',
      'sla',
      'contacts_section',
    ])
    expect(rendered(record({}, { isPhone: true })).panelSectionOrder).toEqual([
      'sla',
      'next_step',
    ])
  })

  it('draws the contacts in place of the layout section, a tab on a phone', () => {
    const desktop = section(rendered(record()), 'contacts_section')
    expect(desktop).toMatchObject({
      label: '',
      title: 'Contacts',
      component: { name: 'Contacts/DealContactsSection.vue' },
    })
    expect(desktop.phone).toBeUndefined()

    const phone = rendered(
      record(
        { contacts: [{ contact: 'C1' }, { contact: 'C2' }] },
        { isPhone: true },
      ),
    )
    const tab = section(phone, 'contacts_section')
    expect(tab.component).toEqual({ name: 'Contacts/DealContactsPhone.vue' })
    expect(tab.count).toBe(2)
    expect(phone.tabOrder.slice(0, 2)).toEqual(['activity', 'contacts_section'])
  })

  it("adds a contact from the tab's +, people at the organization first", () => {
    const { action } = section(rendered(record()), 'contacts_section')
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
    const context = rendered(record())
    expect(context.tabs.map((tab) => tab.name)).toEqual([
      'Events',
      'WhatsApp',
      'Quotations',
    ])
    const quotations = context.tabs[2]
    expect(quotations.props).toEqual({ deal: 'DEAL-1' })
    expect(quotations.condition()).toBe(false)
    canViewQuotations.value = true
    expect(quotations.condition()).toBe(true)
    canViewQuotations.value = false
    expect(context.activityTabs).toEqual(['calls', 'tasks', 'notes'])
  })
})
