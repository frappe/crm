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
vi.mock('frappe-ui', () => ({ getCachedResource: () => sections }))
vi.mock('@/utils/dialogs', () => ({}))
vi.mock('@/components/Activities/whatsAppTab', () => ({
  getWhatsAppTab: () => ({ name: 'WhatsApp' }),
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

const { CRMLead } = await import('@/doctypes/crm_lead/record.js')

function record(doc = {}, { isPhone = false } = {}) {
  const controller = new CRMLead()
  controller.doc = { name: 'LEAD-1', status: 'New', lead_name: 'Priya', ...doc }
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

beforeEach(() => {
  vi.clearAllMocks()
  tasks = []
})

describe('CRM Lead record script', () => {
  it('asks why on a Lost status and keeps the answer for the save', async () => {
    const controller = record()
    askLostReason.mockResolvedValue({ lost_reason: 'Price', lost_notes: '' })
    controller.value = 'Lost'
    controller.oldValue = 'New'
    controller.doc.status = 'Lost'
    await controller.status()

    expect(askLostReason).toHaveBeenCalledWith('CRM Lead')
    expect(controller.doc).toMatchObject({
      status: 'Lost',
      lost_reason: 'Price',
    })
  })

  it('puts the old status back when the reason is cancelled', async () => {
    const controller = record()
    askLostReason.mockResolvedValue(null)
    controller.value = 'Lost'
    controller.oldValue = 'New'
    controller.doc.status = 'Lost'
    await controller.status()

    expect(controller.doc.status).toBe('New')
  })

  it('asks nothing for another status, or a lead that says why it was lost', async () => {
    const open = record()
    open.value = 'New'
    await open.status()
    const explained = record({ lost_reason: 'Other', lost_notes: 'Too slow' })
    explained.value = 'Lost'
    await explained.status()

    expect(askLostReason).not.toHaveBeenCalled()
  })

  it('reloads the assignees after a save that changed the owner', () => {
    const controller = record()
    controller.onSave()
    expect(assignees.reload).not.toHaveBeenCalled()

    controller.lead_owner()
    controller.onSave()
    controller.onSave()
    expect(assignees.reload).toHaveBeenCalledTimes(1)
    expect(sections.reload).not.toHaveBeenCalled()
  })

  it('reloads the side panel sections after a save that changed the status', async () => {
    const controller = record()
    controller.value = 'New'
    await controller.status()
    controller.onSave()
    controller.onSave()
    expect(sections.reload).toHaveBeenCalledTimes(1)
  })

  it('ends the header with Convert to deal, off for a lost lead', () => {
    const context = rendered(record())
    const convert = context.header.find((item) => item?.primary)
    expect(convert).toMatchObject({ label: 'Convert to deal', disabled: false })
    expect(context.header[0]).toMatchObject({ name: 'enrich' })

    convert.onClick()
    expect(showComponentDialog).toHaveBeenCalledWith(
      { name: 'Modals/ConvertToDealModal.vue' },
      { lead: expect.objectContaining({ name: 'LEAD-1' }) },
    )

    const lost = rendered(record({ status: 'Lost' }))
    const disabled = lost.header.find((item) => item?.primary)
    expect(disabled.disabled).toBe(true)
    expect(disabled.tooltip).toBe('Cannot convert a lost lead to deal')
  })

  it('on a phone: no Enrich, Convert in a sheet, and SLA before the next step', () => {
    const context = rendered(record({}, { isPhone: true }))
    expect(context.header.filter(Boolean)).toMatchObject([
      { primary: true, label: 'Convert' },
    ])
    expect(context.panelSectionOrder).toEqual(['sla', 'next_step'])

    context.header.find((item) => item?.primary).onClick()
    expect(showComponentDialog).toHaveBeenLastCalledWith(
      { name: 'Modals/ConvertToDealSheet.vue' },
      { lead: expect.objectContaining({ name: 'LEAD-1' }) },
    )
  })

  it('offers Call with calling set up and a number, Website when set', () => {
    const shown = (doc) =>
      rendered(record(doc))
        .quickActions.filter((action) => action.condition?.() ?? true)
        .map((action) => action.key)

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

  it("schedules an event in the Events tab's form, linked to the lead", () => {
    const schedule = rendered(record()).quickActions.find(
      (action) => action.key === 'scheduleEvent',
    )
    expect(schedule).toMatchObject({
      label: 'Schedule event',
      icon: 'lucide-calendar-plus',
    })
    schedule.run()
    expect(showComponentDialog).toHaveBeenLastCalledWith(
      { name: 'Modals/EventModal.vue' },
      { doctype: 'CRM Lead', docname: 'LEAD-1' },
    )

    const phone = rendered(record({}, { isPhone: true }))
    expect(
      phone.quickActions.find((action) => action.key === 'scheduleEvent').label,
    ).toBe('Schedule')
  })

  it('opens on Activity, with Events and WhatsApp tabs', () => {
    const context = rendered(record())
    expect(context.tabOrder[0]).toBe('activity')
    expect(context.tabs.map((tab) => tab.name)).toEqual(['Events', 'WhatsApp'])
  })

  it('shows its Calls, Tasks and Notes tabs before they have rows', () => {
    expect(rendered(record()).activityTabs).toEqual(['calls', 'tasks', 'notes'])
  })

  it("puts Schedule event at the end of the Events tab's bar", () => {
    const [events] = rendered(record()).tabs
    expect(events.action).toMatchObject({
      label: 'Schedule event',
      icon: 'lucide-calendar-plus',
    })
    showComponentDialog.mockClear()
    events.action.run()
    expect(showComponentDialog).toHaveBeenCalledWith(
      { name: 'Modals/EventModal.vue' },
      { doctype: 'CRM Lead', docname: 'LEAD-1' },
    )
  })

  it('shows the next step on a desktop only while there is one', () => {
    const desktop = rendered(record()).panelSections[0]
    expect(desktop).toMatchObject({ name: 'next_step', phone: 'glance' })
    expect(desktop.condition()).toBe(false)
    tasks = [{ name: 'T1', status: 'Todo', due_date: '2026-12-08' }]
    expect(desktop.condition()).toBe(true)
    expect(desktop.props.followUpTitle).toBe('Follow up with Priya')

    tasks = []
    const phone = rendered(record({}, { isPhone: true })).panelSections[0]
    expect(phone.condition()).toBe(true)
  })

  it('follows up in a sheet on a phone, in the task form on a desktop', () => {
    const phone = rendered(record({}, { isPhone: true }))
    phone.quickActions.find((action) => action.key === 'followUp').run()
    expect(openFollowUpSheet).toHaveBeenCalledWith(
      expect.objectContaining({
        doctype: 'CRM Lead',
        docname: 'LEAD-1',
        title: 'Follow up with Priya',
      }),
    )

    const desktop = rendered(record())
    desktop.quickActions.find((action) => action.key === 'followUp').run()
    expect(openFollowUpForm).toHaveBeenCalledWith(
      expect.objectContaining({ doctype: 'CRM Lead', docname: 'LEAD-1' }),
    )
  })
})
