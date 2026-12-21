import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'

// Exotel's webhook events reach the UI on the socket, fired by the test
const socket = { listeners: {} }
socket.on = (event, fn) => (socket.listeners[event] = fn)
socket.off = vi.fn()
const emitEvent = async (data) => {
  socket.listeners.exotel_call(data)
  for (let i = 0; i < 3; i++) await nextTick()
}

vi.mock('frappe-ui', () => ({
  Avatar: { render: () => null },
  Button: { render: () => null },
  toast: { warning: vi.fn(), error: vi.fn() },
  // make_a_call answers at once
  createResource: (options) => {
    if (options.auto) options.onSuccess?.({ CallSid: 'EX1' })
    return { fetch: vi.fn() }
  },
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/stores/global', () => ({ globalStore: () => ({ $socket: socket }) }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ getUser: () => ({ email: 'rep@example.com' }) }),
}))
vi.mock('@/components/RichTextField.vue', () => ({
  default: { render: () => null },
}))
vi.mock('@/components/Telephony/TaskPanel.vue', () => ({
  default: { render: () => null },
}))

// the pill's props, as ExotelCallUI hands them over
const pill = ref({})
vi.mock('@/components/Telephony/CallPill.vue', () => ({
  default: {
    props: ['visible', 'status', 'tone', 'actions'],
    setup(props) {
      return () => ((pill.value = { ...props }), null)
    },
  },
}))

const { default: ExotelCallUI } = await import(
  '@/components/Telephony/ExotelCallUI.vue'
)

let root, app, ui
const labels = () => pill.value.actions.map((action) => action.label)
const outgoing = (fields) => ({
  CallSid: 'EX1',
  Direction: 'outbound-api',
  ...fields,
})

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  root = document.createElement('div')
  document.body.appendChild(root)
  const instance = ref(null)
  app = createApp({ setup: () => () => h(ExotelCallUI, { ref: instance }) })
  app.config.globalProperties.__ = globalThis.__
  app.mount(root)
  ui = instance.value
  ui.setup()
  ui.makeOutgoingCall('+911234567890')
  await nextTick()
})

afterEach(() => {
  app.unmount()
  root.remove()
  vi.restoreAllMocks()
})

describe('Exotel call pill', () => {
  it.each([
    ['failed', 'Call failed'],
    ['canceled', 'No answer'],
    ['busy', 'No answer'],
  ])('ends a "%s" call as "%s" with Close', async (status, shown) => {
    expect(pill.value).toMatchObject({ visible: true, status: 'Calling...' })
    await emitEvent(outgoing({ EventType: 'terminal', Status: status }))
    expect(pill.value).toMatchObject({
      visible: true,
      status: shown,
      tone: 'red',
    })
    expect(labels()).toEqual(['Call again', 'Close'])

    pill.value.actions[1].onClick()
    await nextTick()
    expect(pill.value.visible).toBe(false)
  })

  it('ends a final event with a status it does not know as "Call ended"', async () => {
    await emitEvent(
      outgoing({
        EventType: 'terminal',
        Status: 'rejected',
        DialCallDuration: '125',
      }),
    )
    expect(pill.value).toMatchObject({
      status: 'Call ended · 2:05',
      tone: null,
    })
    expect(labels()).toEqual(['Add a note', 'Close'])
  })

  it('keeps its status on an event it does not know that is not final', async () => {
    await emitEvent(outgoing({ EventType: 'progress', Status: 'queued' }))
    expect(pill.value.status).toBe('Calling...')
    expect(labels()).toEqual([])
  })

  it('names its task button while the call runs on the phone', async () => {
    await emitEvent(
      outgoing({
        EventType: 'answered',
        Status: 'in-progress',
        'Legs[1][Status]': 'in-progress',
      }),
    )
    expect(pill.value.status).toBe('0:00 · on phone')
    expect(pill.value.actions[1]).toMatchObject({
      label: 'Add a task',
      icon: 'lucide-square-check',
    })
  })

  it('ends a missed incoming call that Exotel names "failed"', async () => {
    await emitEvent({
      CallSid: 'EX2',
      Direction: 'incoming',
      CallType: 'incomplete',
      DialCallStatus: 'failed',
    })
    expect(pill.value.status).toBe('Call failed')
  })

  it('ends an incoming call the caller dropped while it rang as "No answer"', async () => {
    await emitEvent({
      CallSid: 'EX3',
      Direction: 'incoming',
      CallType: 'incomplete',
      DialCallStatus: '',
    })
    expect(pill.value.status).toBe('No answer')
    expect(labels()).toEqual(['Call again', 'Close'])
  })
})
