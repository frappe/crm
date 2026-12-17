import { beforeEach, describe, expect, it, vi } from 'vitest'

const createResource = vi.fn((options) => ({ options }))
vi.mock('frappe-ui', () => ({ createResource }))

async function importTelephony() {
  vi.resetModules()
  return import('@/composables/telephony')
}

describe('telephony', () => {
  beforeEach(() => createResource.mockClear())

  it('asks for the call integrations on first use, not at import', async () => {
    const { callEnabled } = await importTelephony()
    expect(createResource).not.toHaveBeenCalled()

    expect(callEnabled.value).toBe(false)
    expect(callEnabled.value).toBe(false)
    expect(createResource).toHaveBeenCalledTimes(1)
    expect(createResource.mock.calls[0][0]).toMatchObject({
      url: 'crm.api.integrations.ui.is_call_integration_enabled',
      auto: true,
    })
  })

  it('turns calling on once an integration is on', async () => {
    const { callEnabled, defaultCallingMedium, useTelephony } =
      await importTelephony()
    const { isEnabled } = useTelephony()
    const [[{ onSuccess }]] = createResource.mock.calls

    onSuccess({
      integrations: { twilio: false, exotel: true },
      default_calling_medium: 'Exotel',
    })

    expect(callEnabled.value).toBe(true)
    expect(isEnabled('exotel')).toBe(true)
    expect(defaultCallingMedium.value).toBe('Exotel')
    expect(createResource).toHaveBeenCalledTimes(1)
  })

  it('follows an integration turned on or off in the settings', async () => {
    const { callEnabled, setEnabled } = await importTelephony()
    setEnabled('twilio', true)
    expect(callEnabled.value).toBe(true)
    setEnabled('twilio', false)
    expect(callEnabled.value).toBe(false)
  })
})
