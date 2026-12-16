import { inboxStore } from '@/stores/inbox'
import { sessionStore } from '@/stores/session'
import { oneRowPerRecord } from '@/utils/inbox'
import { call, createResource, frappeRequest } from 'frappe-ui'
import { computed, ref, shallowRef, watch } from 'vue'

const PAGE_LENGTH = 50
const MAX_PAGE_LENGTH = 100

/**
 * The Inbox rows for `filters` (`get_items`' folder, scope, user and channel).
 * Each list is cached, so reopening it draws at once and then refreshes; a
 * realtime update reloads the open list.
 */
export function useInboxItems(filters) {
  const { user } = sessionStore()
  const inbox = inboxStore()
  const loadingMore = ref(false)
  // the last page came back short, or failed: no more to load
  const ended = ref(false)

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
      ended.value = false
      items.value = createResource({
        url: 'crm.api.inbox.get_items',
        method: 'GET',
        cache: ['InboxItems', ...Object.values(filters.value)],
        params: { ...params.value, page_length: PAGE_LENGTH },
        auto: true,
      })
    },
    { immediate: true },
  )

  const rows = computed(() => oneRowPerRecord(items.value.data || [], user))
  const hasMore = computed(
    () => !ended.value && (items.value.data?.length || 0) >= PAGE_LENGTH,
  )

  async function loadMore() {
    const resource = items.value
    if (loadingMore.value || resource.loading || !hasMore.value) return
    loadingMore.value = true
    try {
      const more = await frappeRequest({
        url: 'crm.api.inbox.get_items',
        method: 'GET',
        params: {
          ...params.value,
          start: resource.data.length,
          page_length: PAGE_LENGTH,
        },
      })
      ended.value = more.length < PAGE_LENGTH
      resource.setData([...resource.data, ...more])
    } catch (error) {
      ended.value = true
      throw error
    } finally {
      loadingMore.value = false
    }
  }

  // keeps the rows already shown, up to the API's page limit
  function refresh() {
    const shown = items.value.data?.length || 0
    const pageLength = Math.min(Math.max(shown, PAGE_LENGTH), MAX_PAGE_LENGTH)
    ended.value = false
    items.value.submit({ ...params.value, page_length: pageLength })
  }
  watch(() => inbox.lastUpdate, refresh)

  /** Mark the session user's own item read or unread: on the row at once, back if the call fails. */
  function setRead(row, read) {
    if (row.user !== user || Boolean(row.is_read) === read) return
    row.is_read = read ? 1 : 0
    const method = read ? 'mark_read' : 'mark_unread'
    call(`crm.api.inbox.${method}`, { items: [row.name] }).catch(() => {
      row.is_read = read ? 0 : 1
    })
  }

  return {
    items,
    rows,
    hasMore,
    loadingMore,
    loadMore,
    setRead,
    isOwn: (row) => row.user === user,
  }
}
