import { createResource } from 'frappe-ui'
import { defineStore } from 'pinia'
import { useDebounceFn, useDocumentVisibility } from '@vueuse/core'
import { computed, getCurrentInstance, ref, watch } from 'vue'
import { sessionStore } from '@/stores/session'
import { viewsStore } from '@/stores/views'
import { INBOX_VIEW_DOCTYPE } from '@/utils/inbox'
import { formatCompactNumber } from '@/utils/numberFormat.js'

/** The session user's Inbox counts, kept live by the server's `crm_inbox_update`. */
export const inboxStore = defineStore('crm-inbox', () => {
  const { $socket } = getCurrentInstance().appContext.config.globalProperties

  const counts = createResource({
    url: 'crm.api.inbox.get_counts',
    method: 'GET',
    // per user: the cache outlives a logout in the browser's storage
    cache: ['crm-inbox-counts', sessionStore().user],
    initialData: { inbox: 0, snoozed: 0, unmatched: 0 },
    auto: true,
  })

  // each pinned Inbox view's unread count, in one request for all of them
  const views = viewsStore()
  const viewCounts = createResource({
    url: 'crm.api.inbox.get_view_counts',
    method: 'GET',
    cache: ['crm-inbox-view-counts', sessionStore().user],
    initialData: {},
  })
  const pinnedViews = computed(() =>
    (views.views.data || [])
      .filter((view) => view.dt === INBOX_VIEW_DOCTYPE && view.pinned)
      .map((view) => `${view.name}:${view.filters}`)
      .join('|'),
  )
  // fetched when the pinned views or their filters change, none when there are none
  watch(
    pinnedViews,
    (pinned) => (pinned ? viewCounts.reload() : viewCounts.setData({})),
    { immediate: true },
  )
  // a burst of updates (a bulk Done) costs one fetch, a steady stream one per 10 s
  const reloadViewCounts = useDebounceFn(
    () => {
      if (pinnedViews.value) viewCounts.reload()
    },
    2000,
    { maxWait: 10_000 },
  )

  // the event reaches only the user's own items: a view of others' items (Everyone,
  // Unassigned, a teammate) catches up when the tab is shown again
  watch(useDocumentVisibility(), (visibility) => {
    if (visibility === 'visible') reloadViewCounts()
  })

  // the latest update's item names, so an open Inbox page reloads its rows;
  // `reconnected` after updates may have been missed
  const lastUpdate = ref(null)

  // the event carries the new counts; it only reaches the user it is for
  function onUpdate(data) {
    if (data?.counts) counts.setData(data.counts)
    lastUpdate.value = { items: data?.items || [] }
    reloadViewCounts()
  }
  $socket?.on('crm_inbox_update', onUpdate)
  // updates sent while the socket was down are lost: fetch the counts again and
  // reload the open lists, as after an update of other items
  $socket?.io.on('reconnect', () => {
    counts.reload()
    reloadViewCounts()
    lastUpdate.value = { items: [], reconnected: true }
  })

  return {
    counts,
    lastUpdate,
    // empty when nothing is open, so no badge shows
    inboxCount: computed(() =>
      counts.data?.inbox ? formatCompactNumber(counts.data.inbox) : '',
    ),
    // a pinned view's count by its name; none for a view with nothing unread
    getViewCount: (name) => {
      const count = viewCounts.data?.[name]
      return count ? formatCompactNumber(count) : ''
    },
  }
})
