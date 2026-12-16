import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

// A user whose ID is not their email.
const jane = {
  name: 'ab12cd34ef',
  email: 'jane@example.com',
  full_name: 'Jane Doe',
  role: 'Sales User',
}

const server = vi.hoisted(() => ({
  responses: {},
  resources: {},
  // users get_user_info can find, and the users lists it was asked for
  users: [],
  userInfoCalls: [],
}))

vi.mock('frappe-ui', () => ({
  createResource(options) {
    const key = options.params?.include_all
      ? 'get_users_full'
      : options.url.split('.').pop()
    const resource = {
      data: options.initialData ?? null,
      async fetch() {
        const raw =
          key === 'get_user_info'
            ? getUserInfo(options.params.users)
            : server.responses[key]
        resource.data = options.transform ? options.transform(raw) : raw
        return resource.data
      },
    }
    server.resources[key] = resource
    return resource
  },
}))

// as the server does: match by ID or email, at most 200 keys a call
function getUserInfo(keys) {
  server.userInfoCalls.push(keys)
  const wanted = new Set(keys.slice(0, 200))
  return server.users.filter((u) => wanted.has(u.name) || wanted.has(u.email))
}

vi.mock('@/stores/session', () => ({
  sessionStore: () => ({ user: 'Administrator' }),
}))

async function freshStore() {
  const { usersStore } = await import('@/stores/users')
  return usersStore()
}

describe('usersStore.getUser by email', () => {
  beforeEach(() => {
    vi.resetModules()
    setActivePinia(createPinia())
    server.responses = {}
    server.resources = {}
    server.users = []
    server.userInfoCalls = []
  })

  it('finds a user by email after the fast fetch', async () => {
    server.responses.get_users = [[jane], [jane]]
    const store = await freshStore()
    await server.resources.get_users.fetch()

    const user = store.getUser('jane@example.com')
    expect(user.name).toBe('ab12cd34ef')
    expect(user.full_name).toBe('Jane Doe')
    expect(store.getUser('ab12cd34ef')).toBe(user)
  })

  it('finds a user by email after the background full fetch', async () => {
    server.responses.get_users = [[], []]
    server.responses.get_users_full = [[jane]]
    const store = await freshStore()
    await server.resources.get_users.fetch()
    await server.resources.get_users_full.fetch()

    const user = store.getUser('jane@example.com')
    expect(user.name).toBe('ab12cd34ef')
    expect(user.full_name).toBe('Jane Doe')
  })

  it('finds a user by email after get_user_info resolves a stub by ID', async () => {
    server.responses.get_users = [[], []]
    server.users = [jane]
    const store = await freshStore()
    await server.resources.get_users.fetch()

    // unknown ID -> stub with no name, then batched get_user_info upgrades it
    expect(store.getUser('ab12cd34ef').full_name).toBe('')
    await vi.waitFor(() =>
      expect(store.getUser('ab12cd34ef').full_name).toBe('Jane Doe'),
    )

    const user = store.getUser('jane@example.com')
    expect(user.name).toBe('ab12cd34ef')
    expect(user.full_name).toBe('Jane Doe')
  })

  it('keeps finding users whose ID is their email', async () => {
    const legacy = { name: 'bob@example.com', email: 'bob@example.com' }
    server.responses.get_users = [[legacy], [legacy]]
    const store = await freshStore()
    await server.resources.get_users.fetch()

    expect(store.getUser('bob@example.com').name).toBe('bob@example.com')
  })

  it('resolves an unknown user after the full list has loaded', async () => {
    server.responses.get_users = [[], []]
    server.responses.get_users_full = [[]]
    server.users = [jane]
    const store = await freshStore()
    await server.resources.get_users.fetch()
    await server.resources.get_users_full.fetch()

    store.getUser('ab12cd34ef')
    await vi.waitFor(() =>
      expect(store.getUser('ab12cd34ef').full_name).toBe('Jane Doe'),
    )
  })

  it('resolves an email placeholder through get_user_info', async () => {
    server.responses.get_users = [[], []]
    server.users = [jane]
    const store = await freshStore()
    await server.resources.get_users.fetch()

    // the placeholder guesses a name from the email until the user loads
    expect(store.getUser('jane@example.com').full_name).toBe('jane')
    await vi.waitFor(() =>
      expect(store.getUser('jane@example.com').name).toBe('ab12cd34ef'),
    )
    expect(store.getUser('jane@example.com').full_name).toBe('Jane Doe')
    expect(store.getUser('ab12cd34ef')).toBe(store.getUser('jane@example.com'))
  })

  it("keeps a user ID over another user's email", async () => {
    // Bob's legacy ID is an address that Jane now uses as her email
    const bob = {
      name: 'bob@example.com',
      email: 'bob@work.com',
      full_name: 'Bob',
    }
    const janeAtBob = { ...jane, email: 'bob@example.com' }
    for (const list of [
      [bob, janeAtBob],
      [janeAtBob, bob],
    ]) {
      vi.resetModules()
      setActivePinia(createPinia())
      server.responses.get_users = [list, list]
      const store = await freshStore()
      await server.resources.get_users.fetch()

      expect(store.getUser('bob@example.com').full_name).toBe('Bob')
      expect(store.getUser('ab12cd34ef').full_name).toBe('Jane Doe')
    }
  })

  it('keeps a user ID over an email when get_user_info returns both', async () => {
    const bob = {
      name: 'bob@example.com',
      email: 'bob@work.com',
      full_name: 'Bob',
    }
    server.responses.get_users = [[], []]
    server.users = [{ ...jane, email: 'bob@example.com' }, bob]
    const store = await freshStore()
    await server.resources.get_users.fetch()

    store.getUser('bob@example.com')
    await vi.waitFor(() =>
      expect(store.getUser('bob@example.com').full_name).toBe('Bob'),
    )
    expect(store.getUser('bob@example.com').name).toBe('bob@example.com')
  })

  it('asks get_user_info for unknown users in chunks of 200', async () => {
    server.responses.get_users = [[], []]
    const last = {
      name: 'id-449',
      email: 'last@example.com',
      full_name: 'Last',
    }
    server.users = [last]
    const store = await freshStore()
    await server.resources.get_users.fetch()

    for (let i = 0; i < 450; i++) store.getUser(`id-${i}`)
    await vi.waitFor(() =>
      expect(store.getUser('id-449').full_name).toBe('Last'),
    )
    expect(server.userInfoCalls.map((keys) => keys.length)).toEqual([
      200, 200, 50,
    ])
  })

  it('never shows a user ID as the name or email', async () => {
    server.responses.get_users = [
      [{ name: 'cd56ef78ab', email: 'sam@example.com' }],
      [],
    ]
    const store = await freshStore()
    await server.resources.get_users.fetch()

    // no full name: the email stands in
    expect(store.getUser('cd56ef78ab').full_name).toBe('sam@example.com')
    // an unknown ID shows nothing until it loads
    expect(store.getUser('ef90ab12cd').email).toBe('')
    expect(store.getUserLabel('ef90ab12cd')).toBe('')
    expect(store.getUserLabel('cd56ef78ab')).toBe('sam@example.com')
  })
})
