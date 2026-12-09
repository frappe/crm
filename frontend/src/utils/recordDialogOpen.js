import { getQuickEntryLayout } from '@/data/quickEntryLayout'
import { seedRecordBody } from '@/data/recordBodyData'
import { getMeta } from '@/stores/meta'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'

const preloaded = new Set()

/**
 * Load what a dialog record's form draws from, its Quick Entry layout and
 * meta, ahead of its first open, so the dialog draws its form at once. Once
 * per doctype; both are kept in IndexedDB after that.
 */
export function preloadRecordDialog(doctype) {
  if (!doctype || preloaded.has(doctype)) return
  preloaded.add(doctype)
  getQuickEntryLayout(doctype)
  getMeta(doctype)
}

/**
 * Open a dialog record from a row that shows it, as a timeline's note: the
 * dialog draws the row until the record loads.
 */
export function openRecordDialog(router, doctype, row) {
  seedRecordBody(doctype, row)
  preloadRecordDialog(doctype)
  return router.push(getDoctypeRoute(doctype, row.name))
}
