import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'

// a Twilio call: listeners by event name, fired by the test
function fakeCall(parameters = {}) {
  const listeners = {}
  return {
    parameters,
    on: (event, fn) => ((listeners[event] ||= []).push(fn), undefined),
    emit: (event, ...args) => listeners[event]?.forEach((fn) => fn(...args)),
    accept: vi.fn(),
    reject: vi.fn(),
    disconnect: vi.fn(),
    mute: vi.fn(),
    isMuted: () => false,
  }
}

const device = { on: vi.fn(), register: vi.fn(), connect: vi.fn() }
vi.mock('@twilio/voice-sdk', () => ({
  Device: vi.fn(function () {
    return device
  }),
}))
vi.mock('frappe-ui', () => ({
  Avatar: { render: () => null },
  call: vi.fn(),
  createResource: () => ({ fetch: vi.fn() }),
  frappeRequest: vi.fn(async () => ({ token: 'token' })),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/composables/doctypeModal', () => ({
  useDoctypeModal: () => ({ showModal: vi.fn() }),
}))
vi.mock('@/utils/recordDialog', () => ({ createInDialog: vi.fn() }))
vi.mock('@framework/ui/telemetry', () => ({
  useTelemetry: () => ({ capture: vi.fn() }),
}))

// the pill's props, as TwilioCallUI hands them over
const pill = ref({})
vi.mock('@/components/Telephony/CallPill.vue', () => ({
  default: {
    props: ['visible', 'status', 'actions', 'openable'],
    setup(props) {
      return () => ((pill.value = { ...props }), null)
    },
  },
}))

const { default: TwilioCallUI } = await import(
  '@/components/Telephony/TwilioCallUI.vue'
)

let root, app, ui
const labels = () => pill.value.actions.map((action) => action.label)
const settle = async () => {
  for (let i = 0; i < 3; i++) await nextTick()
}

async function callOut() {
  const call = fakeCall()
  device.connect.mockResolvedValueOnce(call)
  await ui.makeOutgoingCall('+911234567890')
  await settle()
  return call
}

beforeEach(async () => {
  device.on.mockClear()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  root = document.createElement('div')
  document.body.appendChild(root)
  const instance = ref(null)
  app = createApp({ setup: () => () => h(TwilioCallUI, { ref: instance }) })
  app.config.globalProperties.__ = globalThis.__
  app.mount(root)
  ui = instance.value
  await ui.setup()
  await settle()
})

afterEach(() => {
  app.unmount()
  root.remove()
  vi.restoreAllMocks()
})

describe('Twilio call pill', () => {
  it('starts an outgoing call as the pill and keeps "No answer" when nobody picks up', async () => {
    const call = await callOut()
    expect(pill.value).toMatchObject({ visible: true, status: 'Calling...' })

    call.emit('messageReceived', { content: { CallStatus: 'ringing' } })
    await settle()
    expect(pill.value.status).toBe('Ringing...')
    expect(labels()).toEqual(['End call'])

    // Twilio's own no-answer for the callee's leg, before the call disconnects
    call.emit('messageReceived', { content: { CallStatus: 'no-answer' } })
    await settle()
    expect(pill.value.status).toBe('Calling...')

    call.emit('disconnect')
    await settle()
    expect(pill.value).toMatchObject({
      visible: true,
      status: 'No answer',
      openable: false,
    })
    expect(labels()).toEqual(['Call again', 'Close'])
  })

  it('leaves "Call ended" after an answered call, until closed', async () => {
    const call = await callOut()
    call.emit('accept', fakeCall({ CallSid: 'CA1' }))
    call.emit('messageReceived', { content: { CallStatus: 'in-progress' } })
    await settle()
    expect(labels()).toEqual(['Mute', 'Add a note', 'End call'])

    call.emit('disconnect')
    await settle()
    expect(pill.value).toMatchObject({
      visible: true,
      status: 'Call ended · 0:00',
      openable: false,
    })
    expect(labels()).toEqual(['Add a note', 'Close'])

    pill.value.actions[1].onClick()
    await settle()
    expect(pill.value.visible).toBe(false)
  })

  it("starts a new call clear of the last one's result", async () => {
    const first = await callOut()
    first.emit('disconnect')
    await settle()
    expect(pill.value.status).toBe('No answer')

    await callOut()
    expect(pill.value.status).toBe('Calling...')
    expect(labels()).toEqual(['End call'])
  })

  it('closes when the rep cancels an outgoing call', async () => {
    const call = await callOut()
    pill.value.actions[0].onClick()
    expect(call.disconnect).toHaveBeenCalled()

    call.emit('disconnect')
    await settle()
    expect(pill.value.visible).toBe(false)
  })

  it('closes on a missed incoming call', async () => {
    const [, onIncoming] = device.on.mock.calls.find(([e]) => e == 'incoming')
    const call = fakeCall({ From: '+911234567890', CallSid: 'CA2' })
    onIncoming(call)
    await settle()

    call.emit('cancel')
    await settle()
    expect(pill.value.visible).toBe(false)
  })
})
