import { createResource } from 'frappe-ui'

export const LIST_CONTROLS_URL = 'crm.api.lists.ui.get_list_controls'

// each doctype's latest load, so callers on one page share one request
const loads = {}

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
 * Resolves with the controls, or null on an error.
 */
export function loadListControls(doctype, { refresh = false } = {}) {
  const controls = getListControls(doctype)
  if (controls.loading && refresh) {
    loads[doctype] = Promise.resolve(loads[doctype]).then(() =>
      controls.fetch(),
    )
  } else if (!controls.loading && (refresh || !loads[doctype])) {
    loads[doctype] = controls.fetch()
  }
  return loads[doctype]
}
