import { getListPage } from '@/pageScripts'
import { getDefaultCreate, mergeAction } from '@/pageScripts/actions'
import { runPageAction } from '@/pageScripts/items'
import { reporterFor } from '@/pageScripts/problems'

/**
 * Create a `doctype` record in its default create form: Quick Entry with
 * `values` filled, then `frappe.client.insert`. `afterInsert(doc)` runs once
 * it is saved; closing the form runs nothing.
 */
export function createRecord(doctype, values = {}, afterInsert = null) {
  const layer = {
    item: getDefaultCreate(doctype, afterInsert),
    page: getListPage(doctype),
    report: reporterFor(doctype),
    path: 'create',
  }
  return runPageAction(mergeAction([layer]), { values, reload: false })
}
