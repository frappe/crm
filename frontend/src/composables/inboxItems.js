import { inboxStore } from '@/stores/inbox'
import { sessionStore } from '@/stores/session'
import { getRecordHolders, oneRowPerRecord, recordKey } from '@/utils/inbox'
import { call, createResource, frappeRequest, toast } from 'frappe-ui'
import { useDebounceFn } from '@vueuse/core'
import { computed, ref, shallowRef, watch } from 'vue'

const PAGE_LENGTH = 50
const MAX_PAGE_LENGTH = 100
// how long an own write's realtime update is taken as already on screen
const OWN_WRITE_MS = 10_000
// a busy site's stream of others' changes costs one reload per 2 s, at least one per 10 s
const OTHERS_RELOAD_MS = 2000
const OTHERS_RELOAD_MAX_MS = 10_000

/**
 * The Inbox rows for `filters` (`get_items`' folder, scope, user and channel).
 * Each list is cached, so reopening it draws at once and then refreshes. The
 * realtime event names the user's own changed items; a change of others' items
 * that a pinned view shows comes with none, and reloads every list but Assigned
 * to me, at most once per 2 s. While `isLive` is false, no event reloads it.
 */
export function useInboxItems(filters, { isLive = () => true } = {}) {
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
  // loads and refreshes run one at a time, each on the rows the last one left,
  // so a refresh never drops a page that loaded while it ran
  let queue = Promise.resolve()
  // one waiting refresh covers every update that comes before it starts
  let waitingRefresh = null
  let notifyRefresh = false
  function enqueue(task) {
    const run = queue.then(task)
    queue = run.catch(() => {})
    return run
  }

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
      // the old list's tasks drop their results; the new list need not wait on them
      queue = Promise.resolve()
      waitingRefresh = null
      notifyRefresh = false
      loadingMore.value = false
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

  // a filter change makes a new resource: a task for the old one drops its result
  function loadMore() {
    const resource = items.value
    if (loadingMore.value || resource.loading || !hasMore.value) return
    loadingMore.value = true
    return enqueue(async () => {
      if (resource !== items.value || !hasMore.value) return
      try {
        // the dropped rows left the server's list too, so the next page starts at the shown length;
        // in an Unread only list, so did the rows read here
        const shown = filters.value.unread
          ? resource.data.filter((row) => !row.is_read).length
          : resource.data.length
        const more = await fetchPage(shown, PAGE_LENGTH)
        if (resource !== items.value) return
        ended.value = more.length < PAGE_LENGTH
        resource.setData([...resource.data, ...more])
      } catch {
        // the rows shown stay; scrolling stops asking for more
        if (resource === items.value) ended.value = true
      }
    }).finally(() => (loadingMore.value = false))
  }

  // `notify` says when it fails (a pull to refresh); the promise ends with it
  function refresh({ notify = false } = {}) {
    notifyRefresh ||= notify
    if (waitingRefresh) return waitingRefresh
    const resource = items.value
    waitingRefresh = enqueue(async () => {
      if (resource !== items.value) return
      waitingRefresh = null
      const shouldNotify = notifyRefresh
      notifyRefresh = false
      await reloadShown(resource, shouldNotify)
    })
    return waitingRefresh
  }

  // reloads as many rows as are shown, a page at a time, so a long list keeps its length
  async function reloadShown(resource, notify) {
    // a list still loading brings fresh rows itself
    if (resource.loading) return
    const shown = Math.max(resource.data?.length || 0, PAGE_LENGTH)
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
    if (resource !== items.value) return
    // a short page is the end; a full one may have more behind it
    ended.value = !full
    dropped.value = 0
    // a list whose first load failed has loaded now
    resource.error = null
    resource.setData(fresh)
  }
  const refreshForOthers = useDebounceFn(
    () => {
      if (filters.value.scope !== 'me' && isLive()) refresh()
    },
    OTHERS_RELOAD_MS,
    { maxWait: OTHERS_RELOAD_MAX_MS },
  )
  // an update of only the items this page just changed is already on screen
  watch(
    () => inbox.lastUpdate,
    (update) => {
      const names = update?.items || []
      const isOwn = names.length && names.every(isOwnWrite)
      names.forEach((name) => ownWrites.delete(name))
      if (isOwn || !isLive()) return
      // a change of others' items (a pinned Everyone, Unassigned or teammate
      // view's) names no items; the user's own list does not show it
      if (!names.length && !update?.reconnected) refreshForOthers()
      else refresh()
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
    /** One item by name, in any folder: an open item the loaded rows lack. */
    getItem: (name) =>
      frappeRequest({
        url: 'crm.api.inbox.get_item',
        method: 'GET',
        params: { name },
      }),
    /** The users holding a row's record, the session user first. */
    getHolders: (row) => holders.value.get(recordKey(row)) || [],
  }
}

/** Whether a resource has something to show: its data, from the cache or the server, or its error. */
export function isSettled(resource) {
  return Boolean(resource?.data || resource?.fetched || resource?.error)
}
