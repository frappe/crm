import { defineStore } from 'pinia'
import { createResource } from 'frappe-ui'
import { sessionStore } from './session'
import { computed, reactive } from 'vue'

export const usersStore = defineStore('crm-users', () => {
  const session = sessionStore()

  let usersByName = reactive({})

  // Fast initial fetch — returns only the ~few CRM users so the UI is
  // interactive immediately. Non-CRM user profile data is filled in
  // afterwards by the background `usersFull` fetch (and by `get_user_info`
  // for the race window before that lands).
  const users = createResource({
    url: 'crm.api.team.get_users',
    method: 'GET',
    cache: 'crm-users',
    initialData: [],
    auto: true,
    transform([allUsers, crmUsers]) {
      allUsers = normalizeUsers(allUsers)
      crmUsers = normalizeUsers(crmUsers)
      for (let user of allUsers) {
        usersByName[user.name] = user
        indexByEmail(user)
      }
      return { allUsers, crmUsers }
    },
    onError(error) {
      if (error && error.exc_type === 'AuthenticationError') {
        window.location.href = '/login?redirect-to=/crm'
      }
    },
    onSuccess() {
      scheduleBackgroundFetch()
    },
  })

  // Background full-list fetch fired on browser idle. Only System Manager
  // sessions receive a larger payload here; for others the server returns
  // the same crm-users-only list. Populates usersByName so existing
  // getUser(email) call sites keep working for non-CRM emails (comment
  // authors, doc owners, email recipient typeahead, etc.).
  const usersFull = createResource({
    url: 'crm.api.team.get_users',
    method: 'GET',
    params: { include_all: 1 },
    cache: 'crm-users-full',
    auto: false,
    transform([allUsers]) {
      allUsers = normalizeUsers(allUsers)
      for (let user of allUsers) {
        // upgrade partial get_user_info so always full record is used
        const existing = usersByName[user.name]
        if (existing) {
          Object.assign(existing, user)
        } else {
          usersByName[user.name] = user
        }
        indexByEmail(usersByName[user.name])
      }
      return { allUsers }
    },
  })

  let backgroundFetchScheduled = false
  function scheduleBackgroundFetch() {
    if (backgroundFetchScheduled) return
    backgroundFetchScheduled = true
    const fire = () => usersFull.fetch()
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(fire, { timeout: 5000 })
    } else {
      setTimeout(fire, 2000)
    }
  }

  // Coalesced on-demand resolver. Used when getUser(email) is called for
  // a user that neither the fast fetch nor the background full fetch has.
  const pendingResolves = new Set()
  let flushScheduled = false

  function queueResolve(email) {
    pendingResolves.add(email)
    if (flushScheduled) return
    flushScheduled = true
    queueMicrotask(flush)
  }

  async function flush() {
    flushScheduled = false
    if (!pendingResolves.size) return
    const batch = [...pendingResolves]
    pendingResolves.clear()
    try {
      const r = createResource({
        url: 'crm.api.team.ui.get_user_info',
        params: { users: batch },
        auto: false,
      })
      const records = await r.fetch()
      for (const u of normalizeUsers(records || [])) {
        usersByName[u.name] = { ...usersByName[u.name], ...u }
        indexByEmail(usersByName[u.name])
      }
    } catch (e) {
      // best-effort — the synthesized stub remains on failure
    }
  }

  // A user ID is not always the email, but many places only have the email
  // (participants, mail senders), so a user is found by either.
  function indexByEmail(user) {
    if (user.email && user.email !== user.name) {
      usersByName[user.email] = user
    }
  }

  function getUser(email) {
    if (!email || email === 'sessionUser') {
      email = session.user
    }
    if (!usersByName[email]) {
      // a user ID is not an email, and shouldn't show as a name: leave both empty
      // until the user loads
      const name = email.includes('@') ? email.split('@')[0] : ''
      usersByName[email] = {
        name: email,
        email: email.includes('@') ? email : '',
        full_name: name,
        first_name: name,
        last_name: '',
        user_image: null,
        role: null,
      }
      // the full list may not have it either (a disabled or non-CRM user, or one
      // made after the page loaded), so always ask
      queueResolve(email)
    }
    return usersByName[email]
  }

  function isAdmin(email) {
    return getUser(email).role === 'System Manager'
  }

  function isManager(email) {
    return getUser(email).role === 'Sales Manager' || isAdmin(email)
  }

  function isWebsiteUser(email) {
    return getUser(email).user_type === 'Website User'
  }

  function isSalesUser(email) {
    return getUser(email).role === 'Sales User'
  }

  function isTelephonyAgent(email) {
    return getUser(email).is_telephony_agent
  }

  function getUserRole(email) {
    const user = getUser(email)
    if (user && user.role) {
      return user.role
    }
    return null
  }

  const isCrmUser = (user) => {
    user = user || session.user
    return users.data.crmUsers?.find((u) => u.name === user)
  }

  return {
    users,
    usersFull,
    allUsers: computed(() => usersFull.data?.allUsers || users.data?.allUsers),
    crmUsers: computed(() => users.data?.crmUsers),
    getUser,
    isAdmin,
    isManager,
    isSalesUser,
    isTelephonyAgent,
    getUserRole,
    isWebsiteUser,
    isCrmUser,
  }
})

function normalizeUsers(users) {
  return (users || []).filter(Boolean).map((user) => normalizeUser(user))
}

function normalizeUser(user) {
  const name = user.name || user.email || ''
  const email = user.email || name
  const fallbackName = name || email

  return {
    ...user,
    name,
    email,
    full_name: user.full_name?.trim() || fallbackName,
  }
}
