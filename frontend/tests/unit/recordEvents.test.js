import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive, ref } from 'vue'

const handlers = {}
const socket = {
  on: vi.fn((event, fn) => (handlers[event] = fn)),
  off: vi.fn((event, fn) => {
    if (handlers[event] === fn) delete handlers[event]
  }),
}
const eventsResource = reactive({ data: null, reload: vi.fn() })

vi.mock('@/stores/global', () => ({ globalStore: () => ({ $socket: socket }) }))
vi.mock('@/composables/event', () => ({
  useEvent: () => ({
    eventsResource,
    events: ref([]),
    startEndTime: vi.fn(),
    startDate: vi.fn(),
  }),
}))

const { useRecordEvents } = await import('@/composables/recordEvents')

describe('useRecordEvents', () => {
  let unmount
  let state

  async function mountFor(doctype, docname) {
    const root = document.createElement('div')
    const app = createApp({
      setup() {
        state = useRecordEvents({ doctype, docname })
        return () => h('div')
      },
    })
    app.mount(root)
    unmount = () => app.unmount()
    await nextTick()
  }

  afterEach(() => {
    unmount?.()
    unmount = null
    eventsResource.data = null
    eventsResource.reload.mockReset()
  })

  it('is loaded once the events are in', async () => {
    await mountFor('CRM Deal', 'D-1')
    expect(state.loaded.value).toBe(false)
    eventsResource.data = []
    expect(state.loaded.value).toBe(true)
  })

  it('refetches the events when a guest books or cancels on this record', async () => {
    await mountFor('CRM Deal', 'D-1')
    handlers.crm_booking_invite_update({ doctype: 'CRM Deal', name: 'D-1' })
    expect(eventsResource.reload).toHaveBeenCalledTimes(1)
  })

  it('ignores another record, even one with the same name', async () => {
    await mountFor('CRM Deal', 'D-1')
    handlers.crm_booking_invite_update({ doctype: 'CRM Deal', name: 'D-2' })
    handlers.crm_booking_invite_update({ doctype: 'CRM Lead', name: 'D-1' })
    expect(eventsResource.reload).not.toHaveBeenCalled()
  })

  it('stops listening once the tab closes', async () => {
    await mountFor('CRM Lead', 'L-1')
    unmount()
    unmount = null
    expect(handlers.crm_booking_invite_update).toBeUndefined()
  })
})
