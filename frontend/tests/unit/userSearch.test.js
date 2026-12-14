import { beforeEach, describe, expect, it, vi } from 'vitest'

// users have random IDs, so the address lives in `email`, not in `name`
const users = {
  u1a2b3c4: {
    name: 'u1a2b3c4',
    full_name: 'Anita Rao',
    email: 'anita@acme.in',
  },
  u5d6e7f8: {
    name: 'u5d6e7f8',
    full_name: 'Rahul Shah',
    email: 'rahul@acme.in',
  },
}
const call = vi.fn()

vi.mock('frappe-ui', () => ({
  call: (...args) => call(...args),
  createResource: () => ({}),
  toast: {},
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ getUser: (name) => users[name] }),
}))
vi.mock('@/stores/session', () => ({
  sessionStore: () => ({ user: 'u1a2b3c4' }),
}))
vi.mock('@/data/document', () => ({ useDocument: () => ({}) }))
vi.mock('@/utils', () => ({ copyToClipboard: () => {} }))

import { useUserSearch } from '@/composables/recordPeople'

describe('useUserSearch', () => {
  beforeEach(() => call.mockReset())

  it('describes each user by email, not by ID', async () => {
    call.mockResolvedValue([{ value: 'u5d6e7f8', label: 'Rahul Shah' }])
    const search = useUserSearch(() => [])
    search.reset()
    await vi.waitFor(() => expect(search.options.value).toHaveLength(1))

    expect(search.options.value[0]).toMatchObject({
      value: 'u5d6e7f8',
      label: 'Rahul Shah',
      description: 'rahul@acme.in',
    })
  })

  it('keeps a picked user whose email matches the query', () => {
    const search = useUserSearch(() => ['u1a2b3c4', 'u5d6e7f8'])
    search.query.value = 'rahul@'

    expect(search.options.value.map((option) => option.value)).toEqual([
      'u5d6e7f8',
    ])
  })
})
