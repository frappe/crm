import { frappeRequest } from 'frappe-ui'
import { shallowRef } from 'vue'

const DOCTYPE_LIMIT = 8
const MIN_LENGTH = 2
const REFRESH_AFTER = 5 * 60 * 1000

/** The doctypes the user can read that open in CRM, as `{doctype}` rows; loaded once per page. */
export const searchableDoctypes = shallowRef([])
let loadedAt = 0
let loading = null

/** Loads the list on first use, then again in the background when it is older than 5 minutes. */
export function refreshSearchableDoctypes(now = Date.now()) {
  if (loading || now - loadedAt < REFRESH_AFTER) return loading
  loading = frappeRequest({
    url: 'crm.api.command_palette.get_searchable_doctypes',
    method: 'GET',
  })
    .then((rows) => {
      searchableDoctypes.value = rows || []
      loadedAt = now
    })
    .catch((error) => console.error('Command palette doctypes failed', error))
    .finally(() => (loading = null))
  return loading
}

/**
 * The doctypes with `query` in their name, ranked as the server's `_match_tier`:
 * name starts with it, then a later word does, then inside a word; then by name.
 */
export function matchDoctypes(rows, query) {
  const needle = query.trim().toLowerCase()
  if (needle.length < MIN_LENGTH) return []
  return rows
    .map((row) => ({ row, name: row.doctype.toLowerCase() }))
    .filter(({ name }) => name.includes(needle))
    .map((match) => ({ ...match, tier: matchTier(match.name, needle) }))
    .sort((a, b) => a.tier - b.tier || compare(a.row.doctype, b.row.doctype))
    .slice(0, DOCTYPE_LIMIT)
    .map(({ row }) => row)
}

function matchTier(name, needle) {
  if (name.startsWith(needle)) return 0
  return name.includes(` ${needle}`) ? 1 : 2
}

// code point order, as Python's sort
function compare(a, b) {
  if (a === b) return 0
  return a < b ? -1 : 1
}
