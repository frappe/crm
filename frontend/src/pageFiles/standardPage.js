// "Open standard page": where an app's page replaces a record or list page, or
// the body of a record dialog (pageFiles/pages.js), the same address with
// `?standard=1`. The command palette, a list row's menu, a sidebar link's menu
// and the replaced page's own right-click offer it.
import { getReplacement, isStandardRoute } from '@/pageFiles/pages'
import {
  getDoctypeRoute,
  getListDoctype,
  getRouteRecord,
  getStandardRoute,
} from '@/utils/doctypeRoutes'

/**
 * The standard page of the page `route` opens, `{ doctype, route }`, or null:
 * no app's page replaces it, or `route` already asks for the standard page.
 * `route` is a resolved route.
 */
export function getStandardPage(route) {
  if (isStandardRoute(route)) return null
  // a list route has the view type in its path, a record route in its query
  const viewType = route.params.viewType ?? route.query.viewType
  const options = { viewType, view: route.query.view, standard: true }
  const record = getRouteRecord(route)
  if (record) {
    if (!hasReplacedRecord(record.doctype)) return null
    const to = getDoctypeRoute(record.doctype, record.name, options)
    return { doctype: record.doctype, route: to }
  }
  const doctype = getListDoctype(route)
  if (!doctype || !getReplacement(doctype, 'list')) return null
  return { doctype, route: getDoctypeRoute(doctype, null, options) }
}

/** The opener of a sidebar link's standard page; null when no app's page replaces the page it opens. */
export function getStandardPageOpener(router, to) {
  const standard = getStandardPage(router.resolve(to))
  return standard ? () => router.push(standard.route) : null
}

/** The opener of a list row's standard record page or dialog (`route`, its record route); null when no app's page replaces it. */
export function getStandardRecordOpener(router, doctype, route) {
  if (!hasReplacedRecord(doctype)) return null
  return () => router.push(getStandardRoute(route))
}

/** Whether an app's page replaces `doctype`'s record page, or its record dialog's body. */
export function hasReplacedRecord(doctype) {
  return Boolean(
    getReplacement(doctype, 'record') || getReplacement(doctype, 'body'),
  )
}

/** Open standard page, as a menu item that runs `onClick`; null without one. */
export function standardPageItem(onClick) {
  if (!onClick) return null
  return { label: __('Open standard page'), icon: 'lucide-undo-2', onClick }
}
