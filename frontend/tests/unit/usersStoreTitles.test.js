// The users store owns CRM users' names, so it is what gives them to Link pickers as
// User titles: each user it stores, from any fetch, and never a placeholder.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const jane = {
  name: 'ab12cd34ef',
  email: 'jane@example.com',
  full_name: 'Jane Doe',
}

const server = vi.hoisted(() => ({ responses: {}, resources: {} }))
const { setRecordTitles } = vi.hoisted(() => ({ setRecordTitles: vi.fn() }))

vi.mock('frappe-ui', () => ({
  createResource(options) {
    const key = options.params?.include_all
      ? 'get_users_full'
      : options.url.split('.').pop()
    const resource = {
      data: options.initialData ?? null,
      async fetch() {
        const raw = server.responses[key] ?? []
        resource.data = options.transform ? options.transform(raw) : raw
        return resource.data
      },
    }
    server.resources[key] = resource
    return resource
  },
}))
vi.mock('@/data/linkTitles', () => ({ setRecordTitles }))
vi.mock('@/stores/session', () => ({
  sessionStore: () => ({ user: 'Administrator' }),
}))

async function freshStore() {
  const { usersStore } = await import('@/stores/users')
  return usersStore()
}

beforeEach(() => {
  vi.resetModules()
  setActivePinia(createPinia())
  server.responses = {}
  server.resources = {}
  setRecordTitles.mockReset()
})

describe('users store titles', () => {
  it("gives each fetched user's name as its User title", async () => {
    server.responses.get_users = [[jane], [jane]]
    await freshStore()
    await server.resources.get_users.fetch()
    expect(setRecordTitles).toHaveBeenCalledWith('User', {
      ab12cd34ef: 'Jane Doe',
    })
  })

  it('gives no title for a placeholder of a user not loaded yet', async () => {
    const store = await freshStore()
    store.getUser('ab12cd34ef')
    expect(setRecordTitles).not.toHaveBeenCalled()
  })
})
