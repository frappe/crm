import { describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'

// frappe-ui's createResource: a cache key already taken returns that
// resource, and the new options (an onData among them) are dropped
const { getCachedResource } = vi.hoisted(() => {
  const cached = new Map()
  return {
    getCachedResource: (cache, reactive) => {
      const key = JSON.stringify(cache)
      if (!cached.has(key)) {
        cached.set(
          key,
          reactive({ data: null, loading: false, fetch: () => {} }),
        )
      }
      return cached.get(key)
    },
  }
})
vi.mock('frappe-ui', () => ({
  createResource: (options) => getCachedResource(options.cache, reactive),
}))

const { getMeta } = await import('@/stores/meta')

// the kit's useDoctypeMeta takes the key first, with no onData of ours
function createKitResource(doctype) {
  const resource = getCachedResource(['Meta', doctype], reactive)
  resource.fetch = vi.fn()
  return resource
}

function getdoctypeResponse(doctype) {
  return {
    docs: [{ name: doctype, fields: [{ fieldname: 'organization_name' }] }],
    user_settings: '{}',
  }
}

describe('getMeta on a meta resource the kit made first', () => {
  it('fills the meta once the kit resource loads', async () => {
    const kit = createKitResource('CRM Organization')
    kit.loading = true

    const { doctypeMeta } = getMeta('CRM Organization')
    expect(doctypeMeta.value).toBe(null)

    kit.data = getdoctypeResponse('CRM Organization')
    kit.loading = false
    await nextTick()

    expect(doctypeMeta.value?.name).toBe('CRM Organization')
  })

  it('reads a meta the kit already loaded, without a second fetch', () => {
    const kit = createKitResource('CRM Lead Source')
    kit.data = getdoctypeResponse('CRM Lead Source')

    const { doctypeMeta } = getMeta('CRM Lead Source')

    expect(doctypeMeta.value?.name).toBe('CRM Lead Source')
    expect(kit.fetch).not.toHaveBeenCalled()
  })
})
