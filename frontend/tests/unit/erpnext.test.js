import { describe, expect, it, vi } from 'vitest'

const createResource = vi.fn((options) => ({ options }))
vi.mock('frappe-ui', () => ({ createResource }))

describe('canViewQuotations', () => {
  it('asks the server on first read, not at import', async () => {
    const { canViewQuotations } = await import('@/composables/erpnext')
    expect(createResource).not.toHaveBeenCalled()

    expect(canViewQuotations.value).toBe(false)
    expect(createResource).toHaveBeenCalledTimes(1)
    const [[{ url, method, auto, onSuccess }]] = createResource.mock.calls
    expect(url).toMatch(/crm\.api\.integrations\.ui\.can_view_quotations$/)
    expect(method).toBe('GET')
    expect(auto).toBe(true)

    onSuccess(1)
    expect(canViewQuotations.value).toBe(true)
    expect(createResource).toHaveBeenCalledTimes(1)
  })
})

describe('canCreateQuotations', () => {
  it('asks its own gate once, and is false until it answers', async () => {
    createResource.mockClear()
    const { canCreateQuotations } = await import('@/composables/erpnext')
    expect(canCreateQuotations.value).toBe(false)
    expect(canCreateQuotations.value).toBe(false)
    expect(createResource).toHaveBeenCalledTimes(1)
    const [[{ url, onSuccess }]] = createResource.mock.calls
    expect(url).toMatch(/crm\.api\.integrations\.ui\.can_create_quotations$/)

    onSuccess(true)
    expect(canCreateQuotations.value).toBe(true)
  })
})
