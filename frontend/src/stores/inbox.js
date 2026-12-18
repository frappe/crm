import { createResource } from 'frappe-ui'
import { defineStore } from 'pinia'
import { computed, getCurrentInstance, ref } from 'vue'
import { sessionStore } from '@/stores/session'
import { formatCompactNumber } from '@/utils/numberFormat.js'

/** The session user's Inbox counts, kept live by the server's `crm_inbox_update`. */
export const inboxStore = defineStore('crm-inbox', () => {
  const { $socket } = getCurrentInstance().appContext.config.globalProperties

  const counts = createResource({
    url: 'crm.api.inbox.get_counts',
    method: 'GET',
    // per user: the cache outlives a logout in the browser's storage
    cache: ['crm-inbox-counts', sessionStore().user],
    initialData: { inbox: 0, snoozed: 0 },
    auto: true,
  })

  // the latest update's item names, so an open Inbox page reloads its rows;
  // `reconnected` after updates may have been missed
  const lastUpdate = ref(null)

  // the event carries the new counts; it only reaches the user it is for
  function onUpdate(data) {
    if (data?.counts) counts.setData(data.counts)
    lastUpdate.value = { items: data?.items || [] }
  }
  $socket?.on('crm_inbox_update', onUpdate)
  // updates sent while the socket was down are lost: fetch the counts again and
  // reload the open lists, as after an update of other items
  $socket?.io.on('reconnect', () => {
    counts.reload()
    lastUpdate.value = { items: [], reconnected: true }
  })

  return {
    counts,
    lastUpdate,
    // empty when nothing is open, so no badge shows
    inboxCount: computed(() =>
      counts.data?.inbox ? formatCompactNumber(counts.data.inbox) : '',
    ),
  }
})
