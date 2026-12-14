import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const frappeRequest = vi.fn()
vi.mock('frappe-ui', () => ({
  frappeRequest: (...args) => frappeRequest(...args),
}))

import { organizationsStore } from '@/stores/organizations'

const flush = () => new Promise((resolve) => setTimeout(resolve, 60))

describe('organizationsStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    frappeRequest.mockReset()
    frappeRequest.mockImplementation(({ params }) =>
      Promise.resolve(
        JSON.parse(params.filters).name[1].map((name) => ({
          name,
          organization_logo: `/files/${name}.png`,
        })),
      ),
    )
  })

  it('loads the organizations asked for in one tick with one GET request', async () => {
    const store = organizationsStore()
    expect(store.getOrganization('Acme')).toBeUndefined()
    store.getOrganization('Globex')
    store.getOrganization('Acme')
    await flush()

    expect(frappeRequest).toHaveBeenCalledTimes(1)
    const { url, method, params } = frappeRequest.mock.calls[0][0]
    expect(url).toBe('/api/method/frappe.client.get_list')
    expect(method).toBe('GET')
    expect(JSON.parse(params.fields)).toEqual(['name', 'organization_logo'])
    expect(JSON.parse(params.filters)).toEqual({
      name: ['in', ['Acme', 'Globex']],
    })
    expect(params.limit_page_length).toBe(2)
    expect(store.getOrganization('Acme').organization_logo).toBe(
      '/files/Acme.png',
    )
  })

  it('splits a long list of organizations into requests of 100 names', async () => {
    const store = organizationsStore()
    for (let index = 0; index < 250; index++)
      store.getOrganization(`Org ${index}`)
    await flush()

    const sizes = frappeRequest.mock.calls.map(
      ([{ params }]) => JSON.parse(params.filters).name[1].length,
    )
    expect(sizes).toEqual([100, 100, 50])
    expect(store.getOrganization('Org 249').name).toBe('Org 249')
  })

  it('asks the server once per organization until reload', async () => {
    const store = organizationsStore()
    store.getOrganization('Acme')
    await flush()
    store.getOrganization('Acme')
    store.getOrganization(null)
    await flush()
    expect(frappeRequest).toHaveBeenCalledTimes(1)

    store.reload()
    expect(store.getOrganization('Acme')).toBeUndefined()
    await flush()
    expect(frappeRequest).toHaveBeenCalledTimes(2)
  })

  it('asks again after a failed request', async () => {
    frappeRequest.mockRejectedValueOnce(new Error('offline'))
    const store = organizationsStore()
    store.getOrganization('Acme')
    await flush()
    store.getOrganization('Acme')
    await flush()
    expect(frappeRequest).toHaveBeenCalledTimes(2)
    expect(store.getOrganization('Acme').name).toBe('Acme')
  })
})
