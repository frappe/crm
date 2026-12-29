import { getCachedResource, getLocal, saveLocal } from 'frappe-ui'

// each doctype's generic list cache keys, kept so a save patches lists that
// are only in IndexedDB too: one opened before a reload or in another tab
const KEYS_STORAGE = 'crm-generic-list-keys'

/** Keeps a generic list's cache key, so a saved or deleted record updates its row. */
export function trackCachedList(doctype, cacheKey) {
  const keys = getTrackedKeys()
  const storageKey = JSON.stringify(cacheKey)
  if (keys[doctype]?.includes(storageKey)) return
  keys[doctype] = [...(keys[doctype] || []), storageKey]
  localStorage.setItem(KEYS_STORAGE, JSON.stringify(keys))
}

/** A saved record's new values in its rows of every cached list. */
export function updateCachedRows(doctype, doc) {
  const update = (row) =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key,
        key in doc ? doc[key] : value,
      ]),
    )
  return changeCachedRows(doctype, (records) =>
    records.map((row) => (row.name === doc.name ? update(row) : row)),
  )
}

/** A deleted record leaves every cached list. */
export function removeCachedRows(doctype, name) {
  return changeCachedRows(doctype, (records) =>
    records.filter((row) => row.name !== name),
  )
}

// frappe-ui stores a cached resource under its JSON key
async function changeCachedRows(doctype, change) {
  for (const storageKey of getTrackedKeys()[doctype] || []) {
    const resource = getCachedResource(JSON.parse(storageKey))
    if (resource?.data) {
      const data = getChangedData(resource.data, change)
      resource.setData(data)
      saveLocal(storageKey, data)
      continue
    }
    const stored = await getLocal(storageKey)
    if (stored) saveLocal(storageKey, getChangedData(stored, change))
  }
}

function getTrackedKeys() {
  try {
    return JSON.parse(localStorage.getItem(KEYS_STORAGE)) || {}
  } catch {
    return {}
  }
}

/** A list answer holds its rows in records; a kanban answer in each column's records. */
function getChangedData(data, change) {
  if (!Array.isArray(data.records)) {
    const columns = (data.columns || []).map((column) =>
      withRecords(column, change),
    )
    return { ...data, columns }
  }
  return withRecords(data, change)
}

function withRecords(holder, change) {
  const records = change(holder.records || [])
  const removed = (holder.records?.length || 0) - records.length
  if (!removed || typeof holder.total !== 'number')
    return { ...holder, records }
  return { ...holder, records, total: holder.total - removed }
}
