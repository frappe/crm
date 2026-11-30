import { formatCompactNumber } from '@/utils/numberFormat.js'

export function filterUnreadNotifications(list = []) {
  return (list || []).filter((n) => !n.read)
}

export function filterReadNotifications(list = []) {
  return (list || []).filter((n) => Boolean(n.read))
}

export function calculateUnreadCount(list = []) {
  const count = filterUnreadNotifications(list).length
  return count ? formatCompactNumber(count) : 0
}

export function optimisticMarkAllAsRead(list = []) {
  return (list || []).map((n) => ({ ...n, read: true }))
}

export function optimisticMarkAsRead(list = [], notificationName) {
  return (list || []).map((n) => {
    if (n.name === notificationName) {
      return { ...n, read: true }
    }
    return n
  })
}
