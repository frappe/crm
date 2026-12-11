// A call's record skeleton takes the summary's shape from its list row before
// the record loads, and from the record after, so the dialog does not jump.
import { createApp, h } from 'vue'

const phone = vi.hoisted(() => ({ isPhone: null }))
vi.mock('@/composables/phone', async () => {
  const { ref } = await import('vue')
  phone.isPhone = ref(false)
  return { isPhone: phone.isPhone }
})
// is_call_integration_enabled's answer; null until it loads
const telephony = vi.hoisted(() => ({ data: null }))
vi.mock('@/composables/telephony', () => ({ loadTelephony: () => telephony }))
const callsOn = (on) =>
  (telephony.data = { integrations: { twilio: on, exotel: false } })

import CallSkeleton, {
  hasPhoneMain,
} from '@pages/doctypes/crm_call_log/RecordBodySkeleton.vue'
import { getSummaryShape } from '@pages/doctypes/crm_call_log/callColumns'

// get_additional_list_data's row, and the same call's record
const row = {
  name: 'c1',
  type: 'Outgoing',
  status: 'Completed',
  recording_url: '/files/call.wav',
  _reference: { doctype: 'CRM Deal', name: 'D1' },
  _note_count: 1,
  _task_count: 1,
}
const record = {
  name: 'c1',
  type: 'Outgoing',
  status: 'Completed',
  recording_url: '/files/call.wav',
  note: 'N1',
  reference_doctype: 'CRM Deal',
  reference_docname: 'D1',
  links: [
    { link_doctype: 'FCRM Note', link_name: 'N1' },
    { link_doctype: 'CRM Task', link_name: '7' },
    { link_doctype: 'Contact', link_name: 'C1' },
  ],
}
const unlinkedRow = {
  name: 'c2',
  type: 'Incoming',
  status: 'Ringing',
  _reference: null,
  _note_count: 0,
  _task_count: 0,
}

function draw(props) {
  const root = document.createElement('div')
  const app = createApp({ render: () => h(CallSkeleton, props) })
  app.config.globalProperties.__ = __
  app.mount(root)
  const rows = [...root.querySelectorAll('.divide-y > div')]
  const shape = {
    hasRecording: Boolean(root.querySelector('.h-9')),
    rows: rows.map((r) => (r.classList.contains('h-11') ? 'line' : 'wraps')),
  }
  app.unmount()
  return shape
}

beforeEach(() => callsOn(false))
afterEach(() => (phone.isPhone.value = false))

describe('getSummaryShape', () => {
  it('reads the same shape from a list row and from the record', () => {
    const shape = { isLinked: true, hasRecording: true, linkedCount: 2 }
    expect(getSummaryShape(row)).toEqual(shape)
    expect(getSummaryShape(record)).toEqual(shape)
  })

  it('counts a note in the note field and its link once, and caps at 50 each', () => {
    const links = Array.from({ length: 60 }, (_, i) => ({
      link_doctype: 'CRM Task',
      link_name: String(i),
    }))
    expect(getSummaryShape({ note: 'N1', links }).linkedCount).toBe(51)
  })

  it('is a call with no lead or deal and nothing linked without either', () => {
    expect(getSummaryShape(null)).toEqual({
      isLinked: false,
      hasRecording: false,
      linkedCount: 0,
    })
    expect(getSummaryShape(unlinkedRow).isLinked).toBe(false)
  })
})

describe("a call's record skeleton", () => {
  it('draws the recording and a row for the deal, the note and the task from a list row', () => {
    expect(draw({ record: row })).toEqual({
      hasRecording: true,
      rows: ['line', 'line', 'line'],
    })
    expect(draw({ record: row })).toEqual(draw({ record }))
  })

  it('wraps each phone row but the "not linked" one, as the summary does', () => {
    phone.isPhone.value = true
    expect(draw({ record: row }).rows).toEqual(['wraps', 'wraps', 'wraps'])
    expect(draw({ record: unlinkedRow })).toEqual({
      hasRecording: false,
      rows: ['line'],
    })
  })
})

describe('hasPhoneMain', () => {
  it('is the call back when a call integration is on', () => {
    expect(hasPhoneMain(row, { canWrite: true })).toBe(false)
    callsOn(true)
    expect(hasPhoneMain(row, { canWrite: true })).toBe(true)
  })

  it('keeps the call back place until the integrations load', () => {
    telephony.data = null
    expect(hasPhoneMain(row, { canWrite: true })).toBe(true)
  })

  it('is Create Lead for a call with no lead or deal the user may change', () => {
    expect(hasPhoneMain(unlinkedRow, { canWrite: true })).toBe(true)
    expect(hasPhoneMain(unlinkedRow, { canWrite: false })).toBe(false)
  })
})
