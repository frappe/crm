import { describe, it, expect } from 'vitest'
import {
  filterUnreadNotifications,
  filterReadNotifications,
  calculateUnreadCount,
  optimisticMarkAllAsRead,
  optimisticMarkAsRead,
} from '@/utils/notificationHelpers'

describe('notificationHelpers', () => {
  const sampleNotifications = [
    { name: 'NOTIF-001', read: false, notification_text: 'Mention 1' },
    { name: 'NOTIF-002', read: true, notification_text: 'Mention 2' },
    { name: 'NOTIF-003', read: false, notification_text: 'Task 1' },
  ]

  it('filters unread notifications accurately', () => {
    const unread = filterUnreadNotifications(sampleNotifications)
    expect(unread).toHaveLength(2)
    expect(unread.map((n) => n.name)).toEqual(['NOTIF-001', 'NOTIF-003'])
  })

  it('filters read notifications accurately', () => {
    const read = filterReadNotifications(sampleNotifications)
    expect(read).toHaveLength(1)
    expect(read[0].name).toBe('NOTIF-002')
  })

  it('calculates unread count correctly', () => {
    expect(calculateUnreadCount(sampleNotifications)).toBe('2')
    expect(calculateUnreadCount([])).toBe(0)
    expect(calculateUnreadCount([{ name: 'N1', read: true }])).toBe(0)
  })

  it('formats large notification counts compactly', () => {
    const manyUnread = Array.from({ length: 1500 }, (_, i) => ({
      name: `NOTIF-${i}`,
      read: false,
    }))
    expect(calculateUnreadCount(manyUnread)).toBe('1.5K')
  })

  it('optimistically marks all notifications as read', () => {
    const updated = optimisticMarkAllAsRead(sampleNotifications)
    expect(updated.every((n) => n.read === true)).toBe(true)
    expect(calculateUnreadCount(updated)).toBe(0)
    expect(filterUnreadNotifications(updated)).toHaveLength(0)
    expect(filterReadNotifications(updated)).toHaveLength(3)
  })

  it('optimistically marks a single notification as read', () => {
    const updated = optimisticMarkAsRead(sampleNotifications, 'NOTIF-001')
    expect(updated.find((n) => n.name === 'NOTIF-001').read).toBe(true)
    expect(updated.find((n) => n.name === 'NOTIF-003').read).toBe(false)
    expect(calculateUnreadCount(updated)).toBe('1')
  })

  it('handles null or empty list gracefully', () => {
    expect(filterUnreadNotifications(null)).toEqual([])
    expect(filterReadNotifications(null)).toEqual([])
    expect(calculateUnreadCount(null)).toBe(0)
    expect(optimisticMarkAllAsRead(null)).toEqual([])
    expect(optimisticMarkAsRead(null, 'N1')).toEqual([])
  })
})
