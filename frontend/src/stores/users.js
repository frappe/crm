import { defineStore } from 'pinia'
import { createResource } from 'frappe-ui'
import { sessionStore } from './session'
import { setRecordTitles } from '@/data/linkTitles'
import { computed, reactive } from 'vue'

const USER_INFO_LIMIT = 200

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
      allUsers.forEach(storeUser)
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
      allUsers.forEach(storeUser)
      return { allUsers }
    },
  })

  // sent with the page boot, so the first page knows the user's role without a request
  const bootUser =
    window.crm_session_user?.name === session.user
      ? window.crm_session_user
      : null
  if (bootUser) storeUser(normalizeUser(bootUser))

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

  function flush() {
    flushScheduled = false
    const keys = [...pendingResolves]
    pendingResolves.clear()
    // the server reads at most USER_INFO_LIMIT keys a call
    for (let i = 0; i < keys.length; i += USER_INFO_LIMIT) {
      resolveUsers(keys.slice(i, i + USER_INFO_LIMIT))
    }
  }

  async function resolveUsers(keys) {
    try {
      const r = createResource({
        url: 'crm.api.team.ui.get_user_info',
        params: { users: keys },
        auto: false,
      })
      normalizeUsers(await r.fetch()).forEach(storeUser)
    } catch (e) {
      // best-effort — the placeholder stays on failure
    }
  }

  // upgrade the record in place, so a placeholder or partial get_user_info
  // record becomes the full one
  function storeUser(user) {
    const existing = usersByName[user.name]
    if (existing?.name === user.name) {
      Object.assign(existing, user, { placeholder: false })
    } else {
      usersByName[user.name] = user
    }
    indexByEmail(usersByName[user.name])
    // Link pickers show the user's name without asking the server
    setRecordTitles('User', { [user.name]: user.full_name })
  }

  // A user ID is not always the email, but many places only have the email
  // (participants, mail senders), so a user is found by either. An ID wins
  // over another user's email.
  function indexByEmail(user) {
    if (!user.email || user.email === user.name) return
    const held = usersByName[user.email]
    if (held && !held.placeholder && held.name === user.email) return
    usersByName[user.email] = user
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
        placeholder: true,
      }
      // the full list may not have it either (a disabled or non-CRM user, or one
      // made after the page loaded), so always ask
      queueResolve(email)
    }
    return usersByName[email]
  }

  /** The name to show for a user: full name, else email, never the User ID. */
  function getUserLabel(id) {
    const user = getUser(id)
    return user.full_name || user.email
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
    if (!users.fetched && bootUser?.name === user) return bootUser
    return users.data.crmUsers?.find((u) => u.name === user)
  }

  return {
    users,
    usersFull,
    allUsers: computed(() => usersFull.data?.allUsers || users.data?.allUsers),
    crmUsers: computed(() => users.data?.crmUsers),
    getUser,
    getUserLabel,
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
  // a legacy User ID is the email; a random one is not, and is never shown
  const email = user.email || (name.includes('@') ? name : '')

  return {
    ...user,
    name,
    email,
    full_name: user.full_name?.trim() || email,
  }
}
