import { createResource } from 'frappe-ui'
import { defineStore } from 'pinia'
import { computed, getCurrentInstance, ref } from 'vue'
import { formatCompactNumber } from '@/utils/numberFormat.js'

/** The session user's Inbox counts, kept live by the server's `crm_inbox_update`. */
export const inboxStore = defineStore('crm-inbox', () => {
  const { $socket } = getCurrentInstance().appContext.config.globalProperties

  const counts = createResource({
    url: 'crm.api.inbox.get_counts',
    method: 'GET',
    cache: 'crm-inbox-counts',
    initialData: { inbox: 0, snoozed: 0 },
    auto: true,
  })

  // the latest update's item names, so an open Inbox page reloads its rows
  const lastUpdate = ref(null)

  // the event carries the new counts; it only reaches the user it is for
  function onUpdate(data) {
    if (data?.counts) counts.setData(data.counts)
    lastUpdate.value = { items: data?.items || [] }
  }
  $socket?.on('crm_inbox_update', onUpdate)

  return {
    counts,
    lastUpdate,
    // empty when nothing is open, so no badge shows
    inboxCount: computed(() =>
      counts.data?.inbox ? formatCompactNumber(counts.data.inbox) : '',
    ),
  }
})
