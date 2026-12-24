import { describe, it, expect, vi, beforeEach } from 'vitest'
import { nextTick, reactive, ref } from 'vue'
import { itemNamed, runRecordScript } from '../fixtures/recordPageScript'

const assignees = { reload: vi.fn() }
// an old-format CRM Lead script's controllers, for its convertToDeal hook
const leadControllers = []
const triggerConvertToDeal = vi.fn()
vi.mock('@/data/document', () => ({
  useDocument: () => ({
    assignees,
    getControllers: () => leadControllers,
    triggerConvertToDeal,
  }),
}))
// the deal's Required Fields layout the convert form draws
const requiredFields = vi.hoisted(() => ({ data: null }))
vi.mock('@/data/quickEntryLayout', () => ({
  getFieldsLayout: () => requiredFields,
}))
vi.mock('@/stores/meta', () => ({
  getMeta: () => ({
    doctypesMeta: {},
    doctypeMeta: {
      value: {
        fields: [
          {
            fieldname: 'custom_budget_band',
            label: 'Budget band',
            fieldtype: 'Data',
            is_custom_field: 1,
          },
        ],
      },
    },
  }),
}))
// the convert's form, as ActionFormDialog would open it: `submit` is the
// user pressing Convert with what `values` the test sets
const openActionForm = vi.hoisted(() => vi.fn())
vi.mock('@/utils/actionForm', () => ({ openActionForm }))
const completeStep = vi.fn()
vi.mock('@/composables/onboarding', () => ({
  useCrmOnboarding: () => ({ completeStep }),
}))
vi.mock('@/stores/session', () => ({ sessionStore: () => ({ user: 'a@b.c' }) }))
const capture = vi.fn()
vi.mock('@framework/ui/telemetry', () => ({
  useTelemetry: () => ({ capture }),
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
const STATUS_TYPES = {
  New: 'Open',
  Lost: 'Lost',
  Unqualified: 'Lost',
  Junk: 'Lost',
}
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
const frappeRequest = vi.hoisted(() => vi.fn())
vi.mock('frappe-ui', () => ({
  getCachedResource: () => sections,
  frappeRequest,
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
  leadControllers.length = 0
  requiredFields.data = null
})

// open the convert form and press Convert with `values` added to its own
async function convertWith(action, values = {}) {
  let opened
  openActionForm.mockImplementationOnce(async (options) => {
    opened = options
    const result = await options.submit(
      { ...options.values, ...values },
      { setError: vi.fn() },
    )
    return { result }
  })
  await action.onClick()
  return opened
}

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

  it('reloads nothing after a save that changed the status', async () => {
    const { controller } = open()
    await controller.onSave(['status'])
    expect(sections.reload).not.toHaveBeenCalled()
    expect(assignees.reload).not.toHaveBeenCalled()
  })

  it('shows the Lost Reason section for each Lost-type status only', () => {
    const shown = (status) =>
      itemNamed(
        open({ status }).stores.value.panelSections,
        'lost_reason_section',
      ).shown
    expect(shown('New')).toBe(false)
    for (const status of ['Lost', 'Unqualified', 'Junk']) {
      expect(shown(status)).toBe(true)
    }
  })

  it('ends the header with Convert to deal, off for a lost lead', async () => {
    const actions = shown(open().stores.value.actions)
    const convert = actions.find((item) => item.primary)
    expect(convert).toMatchObject({
      name: 'convert',
      label: 'Convert to deal',
      disabled: false,
    })
    expect(actions[0]).toMatchObject({ name: 'enrich' })

    const lost = shown(open({ status: 'Lost' }).stores.value.actions)
    const disabled = lost.find((item) => item.primary)
    expect(disabled.disabled).toBe(true)
    expect(disabled.tooltip).toBe('Cannot convert a lost lead to deal')
  })

  it("converts in the deal's Required Fields form, with an existing organization or contact", async () => {
    const call = vi.fn().mockResolvedValue('DEAL-9')
    const { stores, host } = open(
      { lead_owner: 'sam@a.com', custom_budget_band: 'B' },
      { call },
    )
    requiredFields.data = [
      {
        sections: [
          {
            columns: [
              {
                fields: [
                  { fieldname: 'status', fieldtype: 'Link' },
                  { fieldname: 'deal_owner', fieldtype: 'Link' },
                  { fieldname: 'lead_name', fieldtype: 'Data' },
                  {
                    fieldname: 'custom_budget',
                    label: 'Budget band',
                    fieldtype: 'Data',
                    is_custom_field: 1,
                  },
                ],
              },
            ],
          },
        ],
      },
    ]
    const convert = shown(stores.value.actions).find((a) => a.primary)
    const opened = await convertWith(convert, {
      status: 'Won',
      organization: 'Acme',
    })

    expect(opened.form).toEqual({
      doctype: 'CRM Deal',
      layout: 'Required Fields',
      title: 'Convert to deal',
      submitLabel: 'Convert',
      existing: ['organization', 'contact'],
    })
    expect(opened.size).toBe('xl')
    // filled from the lead: the same fieldname, the owner, a custom field's label
    expect(opened.values).toEqual({
      deal_owner: 'sam@a.com',
      lead_name: 'Priya',
      custom_budget: 'B',
    })
    expect(call).toHaveBeenCalledWith('crm.api.lead.convert_to_deal', {
      lead: 'LEAD-1',
      deal: {
        deal_owner: 'sam@a.com',
        lead_name: 'Priya',
        custom_budget: 'B',
        status: 'Won',
      },
      existing_organization: 'Acme',
      existing_contact: undefined,
    })
    expect(host.open).toHaveBeenCalledWith('CRM Deal', 'DEAL-9')
    expect(capture).toHaveBeenCalledWith('convert_lead_to_deal')
    expect(completeStep).toHaveBeenCalledWith(
      'convert_lead_to_deal',
      expect.any(Function),
    )
  })

  it("runs an old-format script's convertToDeal first, with a warning, and sends what it changed", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    leadControllers.push({ convertToDeal() {} })
    triggerConvertToDeal.mockImplementation(async (lead, deal) => {
      deal.next_step = 'Call ' + lead.lead_name
    })
    const call = vi.fn().mockResolvedValue('DEAL-2')
    const { stores } = open({}, { call })
    await convertWith(shown(stores.value.actions).find((a) => a.primary))

    expect(triggerConvertToDeal).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'LEAD-1' }),
      expect.any(Object),
      expect.any(Function),
    )
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('convertToDeal(lead, deal, close) is deprecated'),
    )
    expect(call.mock.calls[0][1].deal).toEqual({ next_step: 'Call Priya' })
    warn.mockRestore()
  })

  it('warns of nothing when no old-format script has convertToDeal', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { stores } = open({}, { call: vi.fn().mockResolvedValue('D') })
    await convertWith(shown(stores.value.actions).find((a) => a.primary))
    expect(triggerConvertToDeal).not.toHaveBeenCalled()
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('shows View deal on a converted lead, and opens its deal', async () => {
    const call = vi.fn().mockResolvedValue({ name: 'DEAL-1' })
    const { stores, host } = runRecordScript(lead, {
      doctype: 'CRM Lead',
      doc: { name: 'LEAD-1', status: 'New', converted: 1 },
      call,
    })
    const viewDeal = shown(stores.value.actions).find((item) => item.primary)
    expect(viewDeal).toMatchObject({ name: 'view_deal', label: 'View deal' })

    await viewDeal.onClick()
    expect(call).toHaveBeenCalledWith('frappe.client.get_value', {
      doctype: 'CRM Deal',
      filters: { lead: 'LEAD-1' },
      fieldname: 'name',
    })
    expect(host.open).toHaveBeenCalledWith('CRM Deal', 'DEAL-1')
    expect(openActionForm).not.toHaveBeenCalled()
  })

  it('swaps Convert for View deal once the open lead is converted', () => {
    const { stores, context } = open()
    const label = () =>
      shown(stores.value.actions).find((item) => item.primary).label
    expect(label()).toBe('Convert to deal')

    context.doc = { ...context.doc, converted: 1 }
    expect(label()).toBe('View deal')
  })

  it('keeps View deal on for a converted lead that was then lost', () => {
    const { actions } = open({ status: 'Lost', converted: 1 }).stores.value
    const viewDeal = shown(actions).find((item) => item.primary)
    expect(viewDeal.label).toBe('View deal')
    expect(viewDeal.disabled).toBeFalsy()
    expect(viewDeal.tooltip).toBeFalsy()
  })

  it('says so when a converted lead has no deal', async () => {
    const { stores, host } = runRecordScript(lead, {
      doctype: 'CRM Lead',
      doc: { name: 'LEAD-1', status: 'New', converted: 1 },
      call: vi.fn().mockResolvedValue(undefined),
    })
    await shown(stores.value.actions)
      .find((item) => item.primary)
      .onClick()
    expect(host.open).not.toHaveBeenCalled()
    expect(host.toast.error).toHaveBeenCalledWith('No deal found for this lead')
  })

  it('on a phone: no Enrich, Convert, and SLA before the next step', () => {
    const { stores } = open({}, { isPhone: true })
    const actions = shown(stores.value.actions)
    expect(actions).toMatchObject([{ primary: true, label: 'Convert' }])
    expect(stores.value.panelSectionOrder).toEqual(['sla', 'next_step'])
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
      expect.objectContaining({ doctype: 'CRM Lead', docname: 'LEAD-1' }),
    )
  })

  it('offers the booking link of the lead, and shows Activity for its email', async () => {
    const lead = open()
    await itemNamed(lead.stores.value.quickActions, 'scheduleEvent').run()
    const [, props] = showComponentDialog.mock.calls.at(-1)
    expect(props.record).toMatchObject({ name: 'LEAD-1', lead_name: 'Priya' })
    props.onEmailOpened()
    expect(lead.host.tabs.activate).toHaveBeenCalledWith('activity')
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
      expect.objectContaining({ doctype: 'CRM Lead', docname: 'LEAD-1' }),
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
    frappeRequest.mockResolvedValueOnce({ product_name: 'Widget', rate: 25 })
    const record = open({ products: [{ idx: 1, qty: 2 }] })
    const [row] = record.context.doc.products
    await record.changeRow('products', row, 'product_code', 'W-1')
    expect(frappeRequest).toHaveBeenCalledWith({
      url: '/api/method/crm.api.deal.get_product_rate_details',
      method: 'GET',
      params: { product_code: 'W-1' },
    })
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

describe("a site's own convert on CRM Lead", () => {
  // the site's Form script: CRM's Convert hidden, its own action with a form
  const site = {
    header: {
      convert: { hidden: true },
      make_deal: {
        label: 'Make deal',
        dialogSize: '3xl',
        form: { doctype: 'CRM Deal', layout: 'Quick Entry' },
        args: (page, values) => ({ doc: { ...values, lead: page.doc.name } }),
        run: 'crm.api.deal.create_deal',
      },
    },
  }

  it('shows and runs the site’s action in place of CRM’s', async () => {
    const { addStoreLayer } = await import('@/pageScripts/merge')
    const doc = { name: 'LEAD-1', status: 'New', lead_name: 'Priya' }
    const crm = runRecordScript(lead, { doctype: 'CRM Lead', doc })
    const call = vi.fn(async () => 'CRM-DEAL-7')
    const own = runRecordScript(site, { doctype: 'CRM Lead', doc, call })
    // check_script knows CRM's convert (test_checker.py); this layer alone does not
    const context = reactive({})
    addStoreLayer(context, crm.stores)
    addStoreLayer(context, own.stores)
    await nextTick()

    const names = context.actions.map((action) => action.name)
    expect(names).toContain('make_deal')
    expect(names).not.toContain('convert')
    const opened = await convertWith(itemNamed(context.actions, 'make_deal'), {
      deal_value: 100,
    })
    expect(opened.form).toEqual({ doctype: 'CRM Deal', layout: 'Quick Entry' })
    expect(opened.size).toBe('3xl')
    expect(call).toHaveBeenCalledWith('crm.api.deal.create_deal', {
      doc: { deal_value: 100, lead: 'LEAD-1' },
    })
  })
})
