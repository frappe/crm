import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'

const state = { events: ref([]), loaded: ref(true) }
const activeEvent = ref(null)
const showEventModal = ref(false)

vi.mock('@/composables/recordEvents', () => ({
  useRecordEvents: () => ({
    events: state.events,
    loaded: state.loaded,
    startEndTime: () => '9:00 am - 9:30 am',
    startDate: () => 'Wed, 23 Dec 2026',
  }),
}))
vi.mock('@/composables/event', () => ({ activeEvent, showEventModal }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    getUserLabel: (user) => ({ 'sarah@example.com': 'Sarah Connor' })[user],
  }),
}))
vi.mock('@/components/UserAvatar.vue', () => ({
  default: { render: () => null },
}))
vi.mock('@/components/MultipleAvatar.vue', () => ({
  default: { render: () => null },
}))
vi.mock('@/components/Activities/TimelineTimestamp.vue', () => ({
  default: { render: () => null },
}))
const { default: EventArea } = await import(
  '@/components/Activities/EventArea.vue'
)

const mounted = []

async function mountArea(events) {
  state.events.value = events
  const root = document.createElement('div')
  document.body.appendChild(root)
  const app = createApp({
    render: () => h(EventArea, { doctype: 'CRM Lead', docname: 'L-1' }),
  })
  app.config.globalProperties.__ = globalThis.__
  app.config.warnHandler = () => {}
  app.mount(root)
  mounted.push(() => {
    app.unmount()
    root.remove()
  })
  await nextTick()
  return root
}

const text = (root) =>
  [...root.querySelectorAll('*')]
    .flatMap((el) => [...el.childNodes].filter((n) => n.nodeType === 3))
    .map((n) => n.textContent.trim())
    .filter(Boolean)
    .join(' ')

const event = (extra = {}) => ({
  name: 'EV-1',
  subject: 'Product demo (Noah Kim)',
  owner: 'sarah@example.com',
  creation: '2026-12-22 09:00:00',
  is_booking: false,
  from_invite: false,
  booking_details: null,
  ...extra,
})

afterEach(() => {
  mounted.splice(0).forEach((unmount) => unmount())
  state.loaded.value = true
})

describe('EventArea', () => {
  it('reads a rep-made event as created by its owner', async () => {
    const root = await mountArea([event()])
    expect(text(root)).toContain('Sarah Connor has created an event')
    expect(text(root)).not.toContain('Booked from your link')
  })

  it('reads a booked meeting as booked by its guest', async () => {
    const root = await mountArea([
      event({
        is_booking: true,
        booking_details: { name: 'Pat Doe', page_title: 'Intro call' },
      }),
    ])
    expect(text(root)).toContain('Pat Doe booked Intro call')
    expect(text(root)).not.toContain('has created an event')
    expect(text(root)).not.toContain('Booked from your link')
  })

  it('tags a meeting booked from a link', async () => {
    const root = await mountArea([
      event({
        is_booking: true,
        from_invite: true,
        booking_details: { name: 'Noah Kim', page_title: 'Product demo' },
      }),
    ])
    expect(text(root)).toContain('Noah Kim booked Product demo')
    expect(text(root)).toContain('Booked from your link')
  })

  it('opens an event from its card', async () => {
    const root = await mountArea([event()])
    root.querySelector('.activity .cursor-pointer').click()
    expect(showEventModal.value).toBe(true)
    expect(activeEvent.value.name).toBe('EV-1')
  })

  it('shows the empty state with no events', async () => {
    const root = await mountArea([])
    expect(text(root)).toContain('No events yet')
  })

  it('shows nothing until the events have loaded', async () => {
    state.loaded.value = false
    const root = await mountArea([])
    expect(text(root)).toBe('')
  })
})
