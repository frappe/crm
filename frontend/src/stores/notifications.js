import { defineStore } from 'pinia'
import { createResource } from 'frappe-ui'
import { computed, ref } from 'vue'
import { formatCompactNumber } from '@/utils/numberFormat.js'
import { useTelemetry } from '@framework/ui/telemetry'

export const visible = ref(false)

// The list holds only the latest notifications, so the unread badge comes from
// its own count, refreshed whenever the list is.
const unreadCount = createResource({
  url: 'crm.api.notifications.get_unread_count',
  method: 'GET',
  initialData: 0,
})

export const notifications = createResource({
  url: 'crm.api.notifications.get_notifications',
  method: 'GET',
  initialData: [],
  auto: true,
  onSuccess: () => unreadCount.reload(),
})

export const unreadNotificationsCount = computed(() => {
  const count = unreadCount.data || 0
  return count ? formatCompactNumber(count) : 0
})

export const notificationsStore = defineStore('crm-notifications', () => {
  const { capture } = useTelemetry()
  const mark_as_read = createResource({
    url: 'crm.api.notifications.mark_as_read',
    onSuccess: () => {
      mark_as_read.params = {}
      notifications.reload()
    },
  })

  function toggle() {
    visible.value = !visible.value
  }

  function mark_doc_as_read(docs) {
    docs = [].concat(docs || [])
    // An empty list would mark every notification as read.
    if (docs.length) {
      mark_as_read.params = { docs }
      mark_as_read.reload()
    }
    toggle()
  }

  /** Mark every notification as read, as the panel's button does. */
  function markAllAsRead() {
    capture('notification_mark_all_as_read')
    mark_as_read.reload()
  }

  return {
    unreadNotificationsCount,
    mark_as_read,
    markAllAsRead,
    mark_doc_as_read,
    toggle,
  }
})
