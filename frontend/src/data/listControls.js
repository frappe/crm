import { createResource } from 'frappe-ui'

export const LIST_CONTROLS_URL = 'crm.api.lists.ui.get_list_controls'

// each doctype's latest load, so callers on one page share one request
const loads = {}
// the doctypes whose controls loaded in this session
const loaded = new Set()

/**
 * A list page's controls from crm.api.lists.ui.get_list_controls: its quick
 * filters, its List script rows and its sort, filter and group by fields.
 * One resource per doctype, kept in IndexedDB; this makes no request.
 */
export function getListControls(doctype) {
  return createResource({
    url: LIST_CONTROLS_URL,
    method: 'GET',
    params: { doctype },
    cache: ['crm-list-controls', doctype],
  })
}

/**
 * Load the controls unless a load runs; `refresh` loads them again, as a list
 * page does when it opens. A refresh while a load runs waits for it and then
 * loads again, so values saved meanwhile are not lost to the older answer.
 * Without `refresh`, controls loaded in this session resolve at once: a list
 * script sets its switches, and so draws the cached rows, without waiting for
 * the page's refresh. Resolves with the controls, or null on an error.
 */
export function loadListControls(doctype, { refresh = false } = {}) {
  const controls = getListControls(doctype)
  if (!refresh && loaded.has(doctype)) return Promise.resolve(controls.data)
  if (controls.loading && refresh) {
    loads[doctype] = Promise.resolve(loads[doctype]).then(() =>
      fetchControls(doctype, controls),
    )
  } else if (!controls.loading && (refresh || !loads[doctype])) {
    loads[doctype] = fetchControls(doctype, controls)
  }
  return loads[doctype]
}

async function fetchControls(doctype, controls) {
  const data = await controls.fetch()
  if (data) loaded.add(doctype)
  return data
}
