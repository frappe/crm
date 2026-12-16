import { shallowRef } from 'vue'
import { getRouteRecord } from '@/utils/doctypeRoutes'

export const RECENT_LIMIT = 5

// one list per user, so a palette drawn from it updates when it changes
const lists = new Map()

// another tab of this browser wrote the list
window.addEventListener('storage', (event) => {
  if (lists.has(event.key)) lists.get(event.key).value = readStored(event.key)
})

/**
 * The user's recent items, newest first: records (`doctype`, `name`, maybe `title`)
 * and palette commands (`command`, the command's id), each with `used_at` (ms).
 * A reactive ref, read from browser storage once; the cache of the server's list.
 */
export function recentList(user) {
  const key = recentKey(user)
  if (!lists.has(key)) lists.set(key, shallowRef(readStored(key)))
  return lists.get(key)
}

export function readRecent(user) {
  return recentList(user).value
}

export function writeRecent(user, items) {
  const list = mergeRecent(items)
  recentList(user).value = list
  localStorage.setItem(recentKey(user), JSON.stringify(list))
  return list
}

/** Puts `item` first, as used now, and returns the new list. */
export function rememberRecent(user, item) {
  return writeRecent(user, [
    { ...item, used_at: Date.now() },
    ...readRecent(user),
  ])
}

export function rememberRoute(route, user) {
  const record = getRouteRecord(route)
  if (record) rememberRecent(user, record)
}

/** The key that makes two items the same one. */
export function recentItemKey(item) {
  return item.command
    ? `command:${item.command}`
    : `record:${item.doctype}:${item.name}`
}

/**
 * Lists merged into one: newest `used_at` first, each item once, five in all. An item
 * keeps a title an older copy of it had, so a record opened from the palette keeps
 * its name after the page itself records the visit.
 */
export function mergeRecent(...lists) {
  const items = lists
    .flat()
    .filter(isRecentItem)
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        (b.item.used_at || 0) - (a.item.used_at || 0) || a.index - b.index,
    )
    .map(({ item }) => item)
  const merged = new Map()
  for (const item of items) {
    const key = recentItemKey(item)
    const kept = merged.get(key)
    if (!kept) merged.set(key, item)
    else if (!kept.title && item.title)
      merged.set(key, { ...kept, title: item.title })
  }
  return [...merged.values()].slice(0, RECENT_LIMIT)
}

/** A record's key in the titles the server gave. */
export function recordTitleKey({ doctype, name }) {
  return `${doctype}\u0001${name}`
}

export function recentNamesByDoctype(recent) {
  const names = {}
  for (const { doctype, name } of recent.filter((item) => !item.command)) {
    names[doctype] = [...(names[doctype] || []), name]
  }
  return names
}

function isRecentItem(item) {
  if (!item || typeof item !== 'object') return false
  if (item.command) return typeof item.command === 'string'
  return typeof item.doctype === 'string' && Boolean(item.name)
}

function readStored(key) {
  try {
    const recent = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(recent) ? mergeRecent(recent) : []
  } catch {
    return []
  }
}

function recentKey(user) {
  return `crm-command-palette-recent:${user || 'anonymous'}`
}
