import { effectScope, nextTick, reactive, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let mailbox
const createResource = vi.fn(() => mailbox)
vi.mock('frappe-ui', () => ({ createResource }))
vi.mock('@/composables/inboxItems', () => ({
  isSettled: (resource) => Boolean(resource?.data || resource?.error),
}))
const showSettings = ref(false)
vi.mock('@/composables/settings', () => ({ showSettings }))
const callEnabled = ref(false)
let calls
vi.mock('@/composables/telephony', () => ({
  callEnabled,
  loadTelephony: () => calls,
}))
const whatsapp = {
  isWhatsAppInstalled: ref(true),
  whatsappEnabled: ref(false),
  reloadWhatsAppEnabled: vi.fn(),
}
vi.mock('@/composables/whatsapp', () => whatsapp)
let manager = true
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ isManager: () => manager }),
}))

const { useInboxChannels } = await import('@/composables/inboxChannels')

let scope
function setup(isNeeded = () => true) {
  scope = effectScope()
  return scope.run(() => useInboxChannels(isNeeded))
}
const states = ({ channels }) =>
  channels.value.map(({ key, connected }) => [key, connected])

beforeEach(() => {
  mailbox = reactive({
    data: null,
    error: null,
    reload: vi.fn(() => Promise.resolve()),
  })
  calls = reactive({ data: { integrations: {} }, error: null })
  callEnabled.value = false
  manager = true
  createResource.mockClear()
})
afterEach(() => scope.stop())

describe('useInboxChannels', () => {
  it('says which channels are connected once their states have loaded', () => {
    const channels = setup()
    expect(channels.isReady.value).toBe(false)
    expect(channels.channels.value).toEqual([])
    mailbox.data = []
    expect(states(channels)).toEqual([
      ['email-accounts', false],
      ['whatsapp', false],
      ['telephony', false],
    ])
    expect(channels.isNoneConnected.value).toBe(true)
    callEnabled.value = true
    expect(channels.isNoneConnected.value).toBe(false)
  })

  it('leaves out a channel whose state cannot be read', () => {
    const channels = setup()
    mailbox.error = { exc_type: 'PermissionError' }
    expect(states(channels).map(([key]) => key)).toEqual([
      'whatsapp',
      'telephony',
    ])
    // unknown is not "none"
    expect(channels.isNoneConnected.value).toBe(false)
  })

  it('asks nothing for a user who cannot connect one, or before it is needed', () => {
    setup(() => false)
    scope.stop()
    manager = false
    const channels = setup()
    expect(createResource).not.toHaveBeenCalled()
    expect(channels.isReady.value).toBe(true)
    expect(channels.channels.value).toEqual([])
  })

  it('asks again when Settings closes', async () => {
    setup()
    showSettings.value = true
    await nextTick()
    expect(mailbox.reload).toHaveBeenCalledTimes(1)
    showSettings.value = false
    await nextTick()
    expect(mailbox.reload).toHaveBeenCalledTimes(2)
    expect(whatsapp.reloadWhatsAppEnabled).toHaveBeenCalledOnce()
  })
})
