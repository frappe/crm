import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const users = vi.hoisted(() => ({ fetched: false, data: [] }))
vi.mock('frappe-ui', () => ({ createResource: () => users }))
vi.mock('@/stores/session', () => ({
  sessionStore: () => ({ user: 'jane@example.com' }),
}))
vi.mock('@/data/linkTitles', () => ({ setRecordTitles: vi.fn() }))

const { usersStore } = await import('@/stores/users')

const jane = {
  name: 'jane@example.com',
  email: 'jane@example.com',
  full_name: 'Jane Doe',
  role: 'Sales Manager',
}

describe('the session user before the users list loads', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    users.fetched = false
    users.data = []
    window.crm_session_user = jane
  })

  it('has the role and name sent with the page', () => {
    const store = usersStore()
    expect(store.isCrmUser()).toBeTruthy()
    expect(store.isManager()).toBe(true)
    expect(store.getUser().full_name).toBe('Jane Doe')
  })

  it('is not a CRM user when the page sent no user, or another one', () => {
    window.crm_session_user = {}
    expect(usersStore().isCrmUser()).toBeFalsy()

    setActivePinia(createPinia())
    window.crm_session_user = { ...jane, name: 'other@example.com' }
    expect(usersStore().isCrmUser()).toBeFalsy()
  })

  it('follows the users list once it is loaded', () => {
    const store = usersStore()
    users.fetched = true
    users.data = { crmUsers: [] }
    expect(store.isCrmUser()).toBeFalsy()
  })

  it('answers only for the session user', () => {
    expect(usersStore().isCrmUser('other@example.com')).toBeFalsy()
  })
})
