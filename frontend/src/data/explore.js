import { call, frappeRequest } from 'frappe-ui'
import { computed, ref, shallowRef } from 'vue'
import { isPhone } from '@/composables/phone'

export const DOCS_URL = 'https://docs.frappe.io/crm'
const api = 'crm.api.explore.catalog'
const entries = shallowRef(null)
const unread = shallowRef([])
const update = shallowRef(null)
const readThisSession = new Set()
const pending = new Map()
const freshness = new Map()
const REFRESH_MS = 60_000

export const exploreEntries = computed(() => entries.value)
export const unreadExploreReleases = computed(() => unread.value)
/** `{ current, available }` when the docs may describe a newer CRM. */
export const exploreUpdate = computed(() => update.value)

/** Resolves to true while the server is still fetching its first copy of the docs. */
export function loadExploreCatalog({ releasesOnly = false } = {}) {
  if (pending.has(releasesOnly)) return pending.get(releasesOnly)
  if (Date.now() - (freshness.get(releasesOnly) ?? 0) < REFRESH_MS) {
    return Promise.resolve()
  }
  const request = requestCatalog(releasesOnly)
  pending.set(releasesOnly, request)
  return request
}

async function requestCatalog(releasesOnly) {
  try {
    const result = await frappeRequest({
      url: `${api}.get_catalog`,
      method: 'GET',
      params: { releases_only: Number(releasesOnly) },
    })
    if (!releasesOnly) entries.value = result.entries
    if (result.loading) return true
    if (!releasesOnly && !result.entries.length) return
    update.value = result.update
    unread.value = result.unread.filter((id) => !readThisSession.has(id))
    freshness.set(releasesOnly, Date.now())
    freshness.set(true, Date.now())
  } finally {
    pending.delete(releasesOnly)
  }
}

export function loadExploreEntry(entryId) {
  return frappeRequest({
    url: `${api}.get_entry`,
    method: 'GET',
    params: { entry_id: entryId },
  })
}

export async function markExploreReleaseRead(entryId) {
  const result = await call(`${api}.mark_release_read`, { entry_id: entryId })
  if (!result.read) return
  readThisSession.add(entryId)
  unread.value = unread.value.filter((id) => id !== entryId)
}

export const exploreOpen = ref(false)
export const exploreEntryId = ref(null)

/** Opens Explore CRM, at a docs page if given. A phone gets the docs site instead. */
export function openExplore(entryId = null) {
  if (isPhone.value) {
    const url = entryId ? `${DOCS_URL}/${entryId}` : DOCS_URL
    return window.open(url, '_blank', 'noopener')
  }
  exploreEntryId.value = entryId
  exploreOpen.value = true
}
