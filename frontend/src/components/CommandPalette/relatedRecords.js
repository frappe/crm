import { frappeRequest } from 'frappe-ui'
import { shallowRef } from 'vue'

// the record pages whose ties the server lists (crm/related_records.py)
const RELATED_DOCTYPES = new Set([
  'CRM Deal',
  'CRM Lead',
  'Contact',
  'CRM Organization',
])
// opening the palette again on the same record within this time asks nothing
const FRESH_MS = 60 * 1000

const keyOf = (record) => `${record.doctype}\u0001${record.name}`

/**
 * The records tied to the open record page (a deal's contacts, organization and
 * lead…), asked once when the palette opens on it: typing re-ranks the rows it
 * already has, and never sends a second request.
 */
export function createRelatedRecords() {
  const state = shallowRef({ key: null, rows: [], loadedAt: 0 })
  let asking = null

  async function load(record) {
    if (!record || !RELATED_DOCTYPES.has(record.doctype)) return
    const key = keyOf(record)
    const { key: loadedKey, loadedAt } = state.value
    if (loadedKey === key && Date.now() - loadedAt < FRESH_MS) return
    if (asking === key) return
    if (loadedKey !== key) state.value = { key, rows: [], loadedAt: 0 }
    asking = key
    try {
      const rows = await frappeRequest({
        url: 'crm.api.command_palette.get_related_records',
        method: 'GET',
        params: { doctype: record.doctype, name: record.name },
      })
      if (state.value.key === key)
        state.value = { key, rows: rows || [], loadedAt: Date.now() }
    } catch (error) {
      // the search still works; the open record's ties only rank as any other
      console.error('Command palette related records failed', error)
    } finally {
      if (asking === key) asking = null
    }
  }

  /** The loaded ties of `record`, else none. */
  function rows(record) {
    return record && state.value.key === keyOf(record) ? state.value.rows : []
  }

  return { load, rows }
}
