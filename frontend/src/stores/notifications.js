import { defineStore } from 'pinia'
import { createResource, toast } from 'frappe-ui'
import { computed, ref } from 'vue'
import {
  filterUnreadNotifications,
  filterReadNotifications,
  calculateUnreadCount,
} from '@/utils/notificationHelpers.js'

export const visible = ref(false)

export const notifications = createResource({
  url: 'crm.api.notifications.get_notifications',
  initialData: [],
  auto: true,
})

export const unreadNotifications = computed(() => {
  return filterUnreadNotifications(notifications.data || [])
})

export const readNotifications = computed(() => {
  return filterReadNotifications(notifications.data || [])
})

export const unreadNotificationsCount = computed(() => {
  return calculateUnreadCount(notifications.data || [])
})

export const isMarkingAllAsRead = ref(false)

export const notificationsStore = defineStore('crm-notifications', () => {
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

  function open() {
    visible.value = true
  }

  function close() {
    visible.value = false
  }

  async function markAllAsRead() {
    if (isMarkingAllAsRead.value) return
    if (!unreadNotifications.value.length) return

    isMarkingAllAsRead.value = true

    // Optimistically mark all notifications in local state as read
    const prevStates = (notifications.data || []).map((n) => ({
      name: n.name,
      read: n.read,
    }))

    if (notifications.data) {
      notifications.data.forEach((n) => {
        n.read = true
      })
    }

    try {
      await mark_as_read.submit({
        notification_name: null,
        doc: null,
      })
      toast.success(__('All notifications marked as read'))
    } catch (err) {
      // Rollback on error
      if (notifications.data) {
        notifications.data.forEach((n) => {
          const prev = prevStates.find((p) => p.name === n.name)
          if (prev) n.read = prev.read
        })
      }
      toast.error(__('Failed to mark notifications as read'))
    } finally {
      isMarkingAllAsRead.value = false
      notifications.reload()
    }
  }

  async function markNotificationAsRead(notification) {
    if (!notification || notification.read) return

    // Optimistic update
    notification.read = true

    try {
      await mark_as_read.submit({
        notification_name: notification.name || null,
        doc: notification.comment || notification.notification_type_doc || null,
      })
    } catch {
      notification.read = false
    } finally {
      notifications.reload()
    }
  }

  function mark_doc_as_read(doc) {
    mark_as_read.params = { doc: doc }
    mark_as_read.reload()
    close()
  }

  return {
    unreadNotifications,
    readNotifications,
    unreadNotificationsCount,
    isMarkingAllAsRead,
    mark_as_read,
    mark_doc_as_read,
    markAllAsRead,
    markNotificationAsRead,
    toggle,
    open,
    close,
  }
})

