import { useListCreate, useListScript } from '@/data/listScript'
import { getListPage } from '@/pageScripts'
import { getDefaultCreate, mergeAction } from '@/pageScripts/actions'
import { runPageAction } from '@/pageScripts/items'
import { reporterFor } from '@/pageScripts/problems'
import { effectScope, reactive } from 'vue'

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

/**
 * Create a `doctype` record as its list's New does (its list.js `create`
 * and the site's hooks on it), with `values` filled, away from its list:
 * the Welcome page, a deal's new contact. Resolves what `run` returned, or
 * null when the user closed the form.
 */
export async function createFromList(doctype, values = {}) {
  const scope = effectScope()
  try {
    const done = await scope.run(() => {
      const script = useListScript(doctype, reactive({ data: null }))
      return useListCreate(doctype, script, null).create(values)
    })
    return done?.result ?? null
  } finally {
    scope.stop()
  }
}
