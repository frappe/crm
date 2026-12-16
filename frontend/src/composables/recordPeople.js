import { useDocument } from '@/data/document'
import {
  getLevelChanges,
  getShareRights,
  getSharedPeople,
  getEveryoneLevel,
} from '@/utils/recordPeople'
import { sessionStore } from '@/stores/session'
import { usersStore } from '@/stores/users'
import { copyToClipboard } from '@/utils'
import { watchDebounced } from '@vueuse/core'
import { call, createResource, toast } from 'frappe-ui'
import { computed, inject, provide, ref } from 'vue'

const sharesCache = {}
const assignPickerKey = Symbol('assignPicker')

/** A record page's Assign to picker opens from its A key: the ref the picker below takes as `open`. */
export function provideAssignPicker() {
  const open = ref(false)
  provide(assignPickerKey, open)
  return open
}

/** The page's Assign to picker `open`, else a picker of its own. */
export function useAssignPickerOpen() {
  return inject(assignPickerKey, () => ref(false), true)
}

/**
 * A record's assignees and shares, and the writes that change them. Writes go through Frappe's
 * own methods; each one re-reads what it changed, so the rows always show what is stored.
 */
export function useRecordPeople(doctype, name, { onChange } = {}) {
  const { assignees } = useDocument(doctype, name)
  const shares = getSharesResource(doctype, name)

  const sharedPeople = computed(() => getSharedPeople(shares.data))
  const everyoneLevel = computed(() => getEveryoneLevel(shares.data))

  async function write(request, resource) {
    try {
      await request()
      return true
    } catch (error) {
      toast.error(error?.messages?.[0] || __('Could not save the change'))
      return false
    } finally {
      await resource.reload().catch(() => {})
      onChange?.()
    }
  }

  return {
    assignees,
    shares,
    sharedPeople,
    everyoneLevel,
    assign: (user) =>
      write(
        () =>
          call('frappe.desk.form.assign_to.add', {
            doctype,
            name,
            assign_to: [user],
          }),
        assignees,
      ),
    unassign: (user) =>
      write(
        () =>
          call('crm.api.record.remove_assignees', {
            doctype,
            name,
            assignees: [user],
          }),
        assignees,
      ),
    /** Shares with each user; resolves to the users it could not share with. */
    share: async (users, level, notify) => {
      const results = await Promise.allSettled(
        users.map((user) =>
          call('frappe.share.add', {
            doctype,
            name,
            user,
            ...getShareRights(level),
            notify: notify ? 1 : 0,
          }),
        ),
      )
      const failed = users.filter((_, i) => results[i].status === 'rejected')
      const error = results.find((result) => result.status === 'rejected')
      if (error) {
        toast.error(
          error.reason?.messages?.[0] || __('Could not share with everyone'),
        )
      }
      await shares.reload().catch(() => {})
      onChange?.()
      return failed
    },
    setLevel: (user, from, to) =>
      write(
        () => setPermissions(doctype, name, user, getLevelChanges(from, to)),
        shares,
      ),
    setCanShare: (user, value) =>
      write(
        () => setPermissions(doctype, name, user, [['share', value ? 1 : 0]]),
        shares,
      ),
    unshare: (user) =>
      write(() => setPermissions(doctype, name, user, [['read', 0]]), shares),
    setEveryoneLevel: (from, to) =>
      write(() => {
        if (!from) {
          return call('frappe.share.add', {
            doctype,
            name,
            everyone: 1,
            ...getShareRights(to),
          })
        }
        const changes = to ? getLevelChanges(from, to) : [['read', 0]]
        return setPermissions(doctype, name, null, changes)
      }, shares),
  }
}

/**
 * A record's people as its controls show them (`{ id, name, image, icon }`), with what the
 * user may change: assigning needs write permission, sharing needs share permission.
 */
export function useRecordPeopleView(doctype, name, options) {
  const { getUser } = usersStore()
  const people = useRecordPeople(doctype, name, options)
  const { permissions: permissionsResource } = useDocument(doctype, name)
  const permissions = computed(
    () => permissionsResource.data?.permissions || {},
  )

  const assignees = computed(() =>
    (people.assignees.data || []).map((assignee) => ({
      id: assignee.name,
      name: assignee.label || assignee.name,
      image: assignee.image,
    })),
  )

  const shared = computed(() => [
    ...(people.everyoneLevel.value
      ? [{ id: 'everyone', name: __('Everyone'), icon: 'lucide-globe' }]
      : []),
    ...people.sharedPeople.value.map(({ user }) => ({
      id: user,
      name: getUser(user).full_name,
      image: getUser(user).user_image,
    })),
  ])

  return {
    people,
    permissions,
    assignees,
    shared,
    canAssign: computed(() => Boolean(permissions.value.write)),
    canShare: computed(() => Boolean(permissions.value.share)),
    copyLink: () => copyToClipboard(window.location.href.split('#')[0]),
  }
}

/**
 * Enabled System Users matching the query, searched on the server with Frappe's User query. The
 * `pinned` users (those already picked) lead the list, so a pick stays visible while the query
 * changes. `offerMe` puts an "Assign to me" row on top until a search starts.
 */
export function useUserSearch(pinned, { offerMe = false } = {}) {
  const { getUser } = usersStore()
  const { user: me } = sessionStore()
  const query = ref('')
  const results = ref([])
  const loading = ref(false)
  let lastRequest = 0

  // a slow answer to an older query never replaces a newer one
  async function run(text) {
    const request = ++lastRequest
    loading.value = true
    try {
      const found = await call('frappe.desk.search.search_link', {
        doctype: 'User',
        txt: text,
        filters: { user_type: 'System User' },
        page_length: 20,
      })
      if (request === lastRequest) {
        results.value = found.map((result) => ({
          value: result.value,
          label: result.label || result.value,
        }))
      }
    } finally {
      if (request === lastRequest) loading.value = false
    }
  }

  watchDebounced(query, run, { debounce: 250 })

  // the search's labels name users the users store may not know yet
  const labels = computed(() =>
    Object.fromEntries(
      results.value.map((result) => [result.value, result.label]),
    ),
  )

  const options = computed(() => {
    const withMe = offerMe && !query.value
    const matches = (user) => matchesQuery(getUser(user), query.value)
    const users = [
      ...(withMe ? [me] : []),
      ...pinned().filter(matches),
      ...results.value.map((result) => result.value),
    ]
    return [...new Set(users)].map((user) => {
      const option = getUserOption(getUser(user), labels.value[user])
      return user === me && withMe
        ? { ...option, label: __('Assign to me') }
        : option
    })
  })

  /** Start a fresh search, as a picker opens. */
  function reset() {
    if (query.value) query.value = ''
    else run('')
  }

  return { query, options, loading, reset }
}

function matchesQuery(user, query) {
  const text = query.trim().toLowerCase()
  if (!text) return true
  return [user.full_name, user.email, user.name].some((value) =>
    value?.toLowerCase().includes(text),
  )
}

function getUserOption(user, searchLabel) {
  const label = searchLabel || user.full_name || user.name
  return {
    value: user.name,
    label,
    avatarLabel: label,
    description: user.email || user.name,
    image: user.user_image,
  }
}

// cached so a revisit paints at once, and re-read so it shows other people's changes
function getSharesResource(doctype, name) {
  const key = `${doctype}:${name}`
  if (sharesCache[key]) {
    sharesCache[key].reload()
    return sharesCache[key]
  }
  sharesCache[key] = createResource({
    url: 'frappe.share.get_users',
    method: 'GET',
    cache: `shares:${key}`,
    params: { doctype, name },
    auto: true,
  })
  return sharesCache[key]
}

// one call per permission, in order: each needs the share the one before it left
async function setPermissions(doctype, name, user, changes) {
  for (const [permission, value] of changes) {
    await call('frappe.share.set_permission', {
      doctype,
      name,
      user,
      permission_to: permission,
      value,
      everyone: user ? 0 : 1,
    })
  }
}
