import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { itemNamed, runRecordScript } from '../fixtures/recordPageScript'

const assignees = { reload: vi.fn() }
vi.mock('@/data/document', () => ({
  useDocument: () => ({ assignees }),
}))
// a ref, as the page reads a timeline's tasks reactively
const tasks = ref([])
vi.mock('@/data/recordActivities', () => ({
  getRecordTasks: () => tasks.value,
  reloadRecordActivities: vi.fn(),
}))
const askLostReason = vi.fn()
vi.mock('@/composables/lostReason', () => ({ askLostReason }))
const showComponentDialog = vi.fn()
vi.mock('@/utils/componentDialogs', () => ({ showComponentDialog }))
const openFollowUpSheet = vi.fn()
vi.mock('@/components/FollowUp/followUpSheet', () => ({ openFollowUpSheet }))
const openFollowUpForm = vi.fn()
vi.mock('@/composables/followUp', () => ({
  openFollowUpForm,
  useAddFollowUp: () => ({ recordCreated: vi.fn() }),
}))
const callEnabled = ref(true)
vi.mock('@/composables/telephony', () => ({ callEnabled }))
const makeCall = vi.fn()
vi.mock('@/stores/global', () => ({ globalStore: () => ({ makeCall }) }))
const STATUS_TYPES = { New: 'Open', Lost: 'Lost' }
vi.mock('@/stores/statuses', () => ({
  statusesStore: () => ({
    leadStatuses: {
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
vi.mock('@/utils/dialogs', () => ({}))
vi.mock('@/components/Activities/whatsAppTab', () => ({
  getWhatsAppTab: () => ({
    label: 'WhatsApp',
    component: {},
    hidden: (page) => page.isNew,
  }),
}))
vi.mock('@/components/Activities/EventsTab.vue', () => ({
  default: { name: 'Activities/EventsTab.vue' },
}))
vi.mock('@/components/Modals/EventModal.vue', () => ({
  default: { name: 'Modals/EventModal.vue' },
}))
vi.mock('@/components/FollowUp/FollowUpQuickAction.vue', () => ({
  default: { name: 'FollowUp/FollowUpQuickAction.vue' },
}))
vi.mock('@/components/FollowUp/NextStepGlance.vue', () => ({
  default: { name: 'FollowUp/NextStepGlance.vue' },
}))
vi.mock('@/components/FollowUp/NextStepSection.vue', () => ({
  default: { name: 'FollowUp/NextStepSection.vue' },
}))
vi.mock('@/components/Modals/ConvertToDealModal.vue', () => ({
  default: { name: 'Modals/ConvertToDealModal.vue' },
}))
vi.mock('@/components/Modals/ConvertToDealSheet.vue', () => ({
  default: { name: 'Modals/ConvertToDealSheet.vue' },
}))
vi.mock('@/components/EnrichFromWebsite.vue', () => ({
  default: { name: 'EnrichFromWebsite.vue' },
}))

const { default: lead } = await import('@pages/doctypes/crm_lead/record.js')

// the header actions the page shows: a hidden one stays in the layer as
// `condition: false`, which the merge leaves out
const shown = (actions) => actions.filter((a) => a.condition !== false)

function open(doc = {}, { isPhone = false, call } = {}) {
  return runRecordScript(lead, {
    doctype: 'CRM Lead',
    childClasses: { products: 'CRMProducts' },
    doc: { name: 'LEAD-1', status: 'New', lead_name: 'Priya', ...doc },
    isPhone,
    call,
  })
}

const shownKeys = (items) =>
  items.filter((item) => item.condition !== false).map((item) => item.key)

beforeEach(() => {
  vi.clearAllMocks()
  tasks.value = []
})

describe('CRM Lead record script', () => {
  it('is a page script with no problem', () => {
    expect(open().problems).toEqual([])
  })

  it('asks why on a Lost status and keeps the answer for the save', async () => {
    const record = open()
    askLostReason.mockResolvedValue({ lost_reason: 'Price', lost_notes: '' })
    await record.change('status', 'Lost')

    expect(askLostReason).toHaveBeenCalled()
    expect(record.context.doc).toMatchObject({
      status: 'Lost',
      lost_reason: 'Price',
    })
  })

  it('puts the old status back when the reason is cancelled', async () => {
    const record = open()
    askLostReason.mockResolvedValue(null)
    await record.change('status', 'Lost')

    expect(record.context.doc.status).toBe('New')
  })

  it('asks nothing for another status, or a lead that says why it was lost', async () => {
    await open().change('status', 'New')
    const explained = open({ lost_reason: 'Other', lost_notes: 'Too slow' })
    await explained.change('status', 'Lost')

    expect(askLostReason).not.toHaveBeenCalled()
    expect(explained.context.doc.status).toBe('Lost')
  })

  it('reloads the assignees after a save that changed the owner', async () => {
    const { controller } = open()
    await controller.onSave(['lead_name'])
    expect(assignees.reload).not.toHaveBeenCalled()

    await controller.onSave(['lead_owner'])
    expect(assignees.reload).toHaveBeenCalledTimes(1)
    expect(sections.reload).not.toHaveBeenCalled()
  })

  it('reloads the side panel sections after a save that changed the status', async () => {
    const { controller } = open()
    await controller.onSave(['status'])
    expect(sections.reload).toHaveBeenCalledTimes(1)
    expect(assignees.reload).not.toHaveBeenCalled()
  })

  it('ends the header with Convert to deal, off for a lost lead', async () => {
    const { actions } = open().stores.value
    const convert = actions.find((item) => item.primary)
    expect(convert).toMatchObject({ label: 'Convert to deal', disabled: false })
    expect(actions[0]).toMatchObject({ name: 'enrich' })

    await convert.onClick()
    expect(showComponentDialog).toHaveBeenCalledWith(
      { name: 'Modals/ConvertToDealModal.vue' },
      { lead: expect.objectContaining({ name: 'LEAD-1' }) },
    )

    const lost = open({ status: 'Lost' }).stores.value.actions
    const disabled = lost.find((item) => item.primary)
    expect(disabled.disabled).toBe(true)
    expect(disabled.tooltip).toBe('Cannot convert a lost lead to deal')
  })

  it('shows View deal on a converted lead, and opens its deal', async () => {
    const call = vi.fn().mockResolvedValue({ name: 'DEAL-1' })
    const { stores, host } = runRecordScript(lead, {
      doctype: 'CRM Lead',
      doc: { name: 'LEAD-1', status: 'New', converted: 1 },
      call,
    })
    const viewDeal = stores.value.actions.find((item) => item.primary)
    expect(viewDeal).toMatchObject({ label: 'View deal', disabled: false })

    await viewDeal.onClick()
    expect(call).toHaveBeenCalledWith('frappe.client.get_value', {
      doctype: 'CRM Deal',
      filters: { lead: 'LEAD-1' },
      fieldname: 'name',
    })
    expect(host.open).toHaveBeenCalledWith('CRM Deal', 'DEAL-1')
    expect(showComponentDialog).not.toHaveBeenCalled()
  })

  it('swaps Convert for View deal once the open lead is converted', () => {
    const { stores, context } = open()
    const label = () => stores.value.actions.find((item) => item.primary).label
    expect(label()).toBe('Convert to deal')

    context.doc = { ...context.doc, converted: 1 }
    expect(label()).toBe('View deal')
  })

  it('keeps View deal on for a converted lead that was then lost', () => {
    const { actions } = open({ status: 'Lost', converted: 1 }).stores.value
    const viewDeal = actions.find((item) => item.primary)
    expect(viewDeal).toMatchObject({ label: 'View deal', disabled: false })
    expect(viewDeal.tooltip).toBeFalsy()
  })

  it('says so when a converted lead has no deal', async () => {
    const { stores, host } = runRecordScript(lead, {
      doctype: 'CRM Lead',
      doc: { name: 'LEAD-1', status: 'New', converted: 1 },
      call: vi.fn().mockResolvedValue(undefined),
    })
    await stores.value.actions.find((item) => item.primary).onClick()
    expect(host.open).not.toHaveBeenCalled()
    expect(host.toast.error).toHaveBeenCalledWith('No deal found for this lead')
  })

  it('on a phone: no Enrich, Convert in a sheet, and SLA before the next step', async () => {
    const { stores } = open({}, { isPhone: true })
    const actions = shown(stores.value.actions)
    expect(actions).toMatchObject([{ primary: true, label: 'Convert' }])
    expect(stores.value.panelSectionOrder).toEqual(['sla', 'next_step'])

    await actions[0].onClick()
    expect(showComponentDialog).toHaveBeenLastCalledWith(
      { name: 'Modals/ConvertToDealSheet.vue' },
      { lead: expect.objectContaining({ name: 'LEAD-1' }) },
    )
  })

  it('offers Call with calling set up and a number, Website when set', () => {
    const shown = (doc) => shownKeys(open(doc).stores.value.quickActions)

    expect(shown({})).toEqual(['followUp', 'scheduleEvent'])
    expect(shown({ mobile_no: '+91 1', website: 'a.in' })).toEqual([
      'call',
      'website',
      'followUp',
      'scheduleEvent',
    ])
    callEnabled.value = false
    expect(shown({ mobile_no: '+91 1' })).toEqual(['followUp', 'scheduleEvent'])
    callEnabled.value = true
  })

  it("schedules an event in the Events tab's form, linked to the lead", async () => {
    const { quickActions } = open().stores.value
    const schedule = itemNamed(quickActions, 'scheduleEvent')
    // the phone's bar has room for one line
    expect(schedule).toMatchObject({
      label: 'Schedule event',
      shortLabel: 'Schedule',
      icon: 'lucide-calendar-plus',
    })
    await schedule.run()
    expect(showComponentDialog).toHaveBeenLastCalledWith(
      { name: 'Modals/EventModal.vue' },
      { doctype: 'CRM Lead', docname: 'LEAD-1' },
    )
  })

  it('opens on Activity, with Events and WhatsApp tabs', () => {
    const { tabs, tabOrder } = open().stores.value
    expect(tabOrder[0]).toBe('activity')
    expect(tabs.map((tab) => tab.name)).toEqual(['events', 'whatsapp'])
    expect(tabs.map((tab) => tab.label)).toEqual(['Events', 'WhatsApp'])
  })

  it('shows its Calls, Tasks and Notes tabs before they have rows', () => {
    expect(open().stores.value.activityTabs).toEqual([
      'calls',
      'tasks',
      'notes',
    ])
  })

  it("puts Schedule event at the end of the Events tab's bar", () => {
    const [events] = open().stores.value.tabs
    expect(events.action).toMatchObject({
      label: 'Schedule event',
      icon: 'lucide-calendar-plus',
    })
    events.action.run()
    expect(showComponentDialog).toHaveBeenCalledWith(
      { name: 'Modals/EventModal.vue' },
      { doctype: 'CRM Lead', docname: 'LEAD-1' },
    )
  })

  it('puts the SLA above the next step, on a desktop and a phone', () => {
    expect(open().stores.value.panelSectionOrder).toEqual(['sla', 'next_step'])
    expect(open({}, { isPhone: true }).stores.value.panelSectionOrder).toEqual([
      'sla',
      'next_step',
    ])
  })

  it('shows the next step on a desktop only while there is one', () => {
    const { stores } = open()
    const nextStep = () => itemNamed(stores.value.panelSections, 'next_step')
    expect(nextStep()).toMatchObject({ phone: 'glance', condition: false })
    tasks.value = [{ name: 'T1', status: 'Todo', due_date: '2026-12-08' }]
    expect(nextStep().condition).toBe(true)
    expect(nextStep().props.followUpTitle).toBe('Follow up with Priya')

    tasks.value = []
    const phone = open({}, { isPhone: true }).stores.value.panelSections[0]
    expect(phone.condition).toBe(true)
  })

  it('follows up in a sheet on a phone, in the task form on a desktop', async () => {
    const phone = open({}, { isPhone: true }).stores.value
    await itemNamed(phone.quickActions, 'followUp').run()
    expect(openFollowUpSheet).toHaveBeenCalledWith(
      expect.objectContaining({
        doctype: 'CRM Lead',
        docname: 'LEAD-1',
        title: 'Follow up with Priya',
      }),
    )

    const desktop = open().stores.value
    await itemNamed(desktop.quickActions, 'followUp').run()
    expect(openFollowUpForm).toHaveBeenCalledWith(
      expect.objectContaining({ doctype: 'CRM Lead', docname: 'LEAD-1' }),
    )
  })

  it('shows nothing of its own in the New Lead dialog, which runs it too', () => {
    const { actions, quickActions, tabs, panelSections } = open({
      name: undefined,
    }).stores.value
    expect(shown(actions)).toEqual([])
    expect(shownKeys(quickActions)).toEqual([])
    expect(tabs.every((tab) => tab.condition() === false)).toBe(true)
    expect(panelSections.every((section) => !section.condition)).toBe(true)
  })
})

describe('CRM Lead products', () => {
  it("fills a picked product's name and rate, with no deal to price for", async () => {
    const call = vi.fn(async () => ({ product_name: 'Widget', rate: 25 }))
    const record = open({ products: [{ idx: 1, qty: 2 }] }, { call })
    const [row] = record.context.doc.products
    await record.changeRow('products', row, 'product_code', 'W-1')
    expect(call).toHaveBeenCalledWith(
      'crm.fcrm.doctype.crm_products.crm_products.get_product_rate_details',
      { product_code: 'W-1', deal: null },
    )
    expect(row).toMatchObject({ product_name: 'Widget', rate: 25, amount: 50 })
  })

  it('keeps amounts and totals as rows change, come and go', async () => {
    const record = open({ products: [] })
    await record.addRow('products', { idx: 1, qty: 4, rate: 10 })
    const [row] = record.context.doc.products
    await record.changeRow('products', row, 'discount_percentage', 25)
    expect(row).toMatchObject({ discount_amount: 10, net_amount: 30 })
    expect(record.context.doc).toMatchObject({ total: 40, net_total: 30 })

    await record.removeRow('products', row)
    expect(record.context.doc).toMatchObject({ total: 0, net_total: 0 })
  })

  it('asks the server nothing on a status change', async () => {
    const call = vi.fn()
    await open({}, { call }).change('status', 'New')
    expect(call).not.toHaveBeenCalled()
  })
})
