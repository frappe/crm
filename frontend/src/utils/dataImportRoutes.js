// Where the import wizard's links lead, on the import page and in the import dialog.
import { importListQuery } from '@/utils/dataImport'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { LIST_FILTERS_QUERY } from '@/utils/genericListView'

/** "Go to list": the doctype's list with only this import's records; null when CRM has no list for it. */
export function getImportListRoute(doc) {
  const route = getDoctypeRoute(doc.reference_doctype)
  if (!route) return null
  return { ...route, query: { ...route.query, ...importListQuery(doc) } }
}

/** "Review pending imports": the Data Imports list, filtered to that doctype's pending ones. */
export function getPendingImportsRoute(doctype) {
  // the list's chip reads "Pending · Leads" (data_import/list.js)
  const filters = { reference_doctype: doctype, status: 'Pending' }
  return {
    name: 'Data Imports',
    query: { [LIST_FILTERS_QUERY]: JSON.stringify(filters) },
  }
}
