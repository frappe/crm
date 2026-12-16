import { getReplacement, isStandardRoute } from '@/pageFiles/pages'
import {
  getDoctypeLabel,
  getDoctypeRoute,
  getListDoctype,
  getRouteRecord,
} from '@/utils/doctypeRoutes'

/**
 * "Open standard page" on a record or list page an app's page replaces
 * (pageFiles/pages.js): the same address with `?standard=1`. None elsewhere.
 */
export function standardPageCommands(route) {
  const to = getStandardRoute(route)
  if (!to) return []
  return [
    {
      id: 'page-open-standard',
      group: getDoctypeLabel(to.doctype),
      title: 'Open standard page',
      icon: 'undo-2',
      keywords: 'standard default original page',
      to: to.route,
    },
  ]
}

function getStandardRoute(route) {
  if (isStandardRoute(route)) return null
  const record = getRouteRecord(route)
  if (record) {
    if (!getReplacement(record.doctype, 'record')) return null
    const { viewType, view } = route.query
    const options = { viewType, view, standard: true }
    return {
      doctype: record.doctype,
      route: getDoctypeRoute(record.doctype, record.name, options),
    }
  }
  const doctype = getListDoctype(route)
  if (!doctype || !getReplacement(doctype, 'list')) return null
  const { viewType } = route.params
  const options = { viewType, view: route.query.view, standard: true }
  return { doctype, route: getDoctypeRoute(doctype, null, options) }
}
