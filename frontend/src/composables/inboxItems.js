import { inboxStore } from '@/stores/inbox'
import { sessionStore } from '@/stores/session'
import { getRecordHolders, oneRowPerRecord, recordKey } from '@/utils/inbox'
import { call, createResource, frappeRequest, toast } from 'frappe-ui'
import { computed, ref, shallowRef, watch } from 'vue'

const PAGE_LENGTH = 50
const MAX_PAGE_LENGTH = 100
// how long an own write's realtime update is taken as already on screen
const OWN_WRITE_MS = 10_000

/**
 * The Inbox rows for `filters` (`get_items`' folder, scope, user and channel).
 * Each list is cached, so reopening it draws at once and then refreshes. The
 * realtime event reaches only the user whose item changed, so it reloads the
 * lists that hold the user's own items: Assigned to me and Everyone I can see.
 */
export function useInboxItems(filters) {
  const { user } = sessionStore()
  const inbox = inboxStore()
  const loadingMore = ref(false)
  // the last page came back short, or failed: no more to load
  const ended = ref(false)
  // rows dropped here since the last fetch: a full page with some dropped still has more behind it
  const dropped = ref(0)
  // items this page changed itself (name → when), whose update need not reload
  // the list; an entry expires, so one whose update came first cannot hide a later message
  const ownWrites = new Map()
  const addOwnWrite = (name) => ownWrites.set(name, Date.now())
  const isOwnWrite = (name) =>
    Date.now() - (ownWrites.get(name) ?? 0) < OWN_WRITE_MS
  // bumped on a filter change or a refresh, so a page that comes back later is dropped
  let version = 0

  // a GET sends null as the text "null", which the API refuses
  const params = computed(() =>
    Object.fromEntries(
      Object.entries(filters.value).filter(([, value]) => value != null),
    ),
  )

  // made in a watch, not a computed: a computed would track the fetch's own
  // reads of the resource and fetch again on every response
  const items = shallowRef(null)
  watch(
    () => JSON.stringify(params.value),
    () => {
      version++
      ended.value = false
      dropped.value = 0
      items.value = createResource({
        url: 'crm.api.inbox.get_items',
        method: 'GET',
        // per user: the cache outlives a logout in the browser's storage
        cache: ['InboxItems', user, ...Object.values(filters.value)],
        params: { ...params.value, page_length: PAGE_LENGTH },
        auto: true,
      })
    },
    { immediate: true },
  )

  const rows = computed(() => oneRowPerRecord(items.value.data || [], user))
  const holders = computed(() => getRecordHolders(items.value.data || [], user))
  const hasMore = computed(
    () =>
      !ended.value &&
      (items.value.data?.length || 0) + dropped.value >= PAGE_LENGTH,
  )

  function fetchPage(start, pageLength) {
    return frappeRequest({
      url: 'crm.api.inbox.get_items',
      method: 'GET',
      params: { ...params.value, start, page_length: pageLength },
    })
  }

  async function loadMore() {
    const resource = items.value
    if (loadingMore.value || resource.loading || !hasMore.value) return
    const started = version
    loadingMore.value = true
    try {
      // the dropped rows left the server's list too, so the next page starts at the shown length
      const more = await fetchPage(resource.data.length, PAGE_LENGTH)
      if (started !== version) return
      ended.value = more.length < PAGE_LENGTH
      resource.setData([...resource.data, ...more])
    } catch {
      // the rows shown stay; scrolling stops asking for more
      if (started === version) ended.value = true
    } finally {
      loadingMore.value = false
    }
  }

  // reloads as many rows as are shown, a page at a time, so a long list keeps
  // its length; `notify` says when it fails (a pull to refresh)
  async function refresh({ notify = false } = {}) {
    const resource = items.value
    const shown = Math.max(resource.data?.length || 0, PAGE_LENGTH)
    const started = ++version
    const fresh = []
    let full = true
    try {
      while (full && fresh.length < shown) {
        const page = await fetchPage(fresh.length, MAX_PAGE_LENGTH)
        fresh.push(...page)
        full = page.length === MAX_PAGE_LENGTH
      }
    } catch {
      // the rows shown stay until the next update or reopen
      if (notify) toast.error(__('Could not refresh the Inbox'))
      return
    }
    if (started !== version) return
    // a short page is the end; a full one may have more behind it
    ended.value = !full
    dropped.value = 0
    resource.setData(fresh)
  }
  // an update of only the items this page just changed is already on screen
  watch(
    () => inbox.lastUpdate,
    (update) => {
      const names = update?.items || []
      const isOwn = names.length && names.every(isOwnWrite)
      names.forEach((name) => ownWrites.delete(name))
      const holdsOwn = ['me', 'all'].includes(filters.value.scope)
      if (holdsOwn && !isOwn) refresh()
    },
  )

  /** Mark the session user's own items (one row or several) read or unread: on the rows at once, back if the call fails. */
  function setRead(rows, read) {
    const changed = []
      .concat(rows)
      .filter((row) => row.user === user && Boolean(row.is_read) !== read)
    if (!changed.length) return
    const names = changed.map((row) => row.name)
    changed.forEach((row) => (row.is_read = read ? 1 : 0))
    names.forEach(addOwnWrite)
    const method = read ? 'mark_read' : 'mark_unread'
    call(`crm.api.inbox.${method}`, { items: names }).catch(() => {
      names.forEach((name) => ownWrites.delete(name))
      changed.forEach((row) => (row.is_read = read ? 0 : 1))
    })
  }

  /** Drop rows that left this list by this page's own action, such as one marked done. */
  function removeRows(names) {
    const resource = items.value
    const kept = (resource.data || []).filter(
      (row) => !names.includes(row.name),
    )
    dropped.value += (resource.data?.length || 0) - kept.length
    names.forEach(addOwnWrite)
    resource.setData(kept)
  }

  return {
    items,
    rows,
    hasMore,
    loadMore,
    refresh,
    setRead,
    removeRows,
    isOwn: (row) => row.user === user,
    /** The users holding a row's record, the session user first. */
    getHolders: (row) => holders.value.get(recordKey(row)) || [],
  }
}
