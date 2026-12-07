import { describe, expect, it, vi } from 'vitest'

const createResource = vi.fn((options) => ({ options }))
vi.mock('frappe-ui', () => ({ createResource }))

describe('canViewQuotations', () => {
  it('asks the server on first read, not at import', async () => {
    const { canViewQuotations } = await import('@/composables/erpnext')
    expect(createResource).not.toHaveBeenCalled()

    expect(canViewQuotations.value).toBe(false)
    expect(createResource).toHaveBeenCalledTimes(1)
    const [[{ url, auto, onSuccess }]] = createResource.mock.calls
    expect(url).toMatch(/erpnext_crm_settings\.can_view_quotations$/)
    expect(auto).toBe(true)

    onSuccess(1)
    expect(canViewQuotations.value).toBe(true)
    expect(createResource).toHaveBeenCalledTimes(1)
  })
})
