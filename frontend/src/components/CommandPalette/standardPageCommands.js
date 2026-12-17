import { getStandardPage } from '@/pageFiles/standardPage'
import { getDoctypeLabel } from '@/utils/doctypeRoutes'

/**
 * "Open standard page" on a record or list page an app's page replaces
 * (pageFiles/standardPage.js). None elsewhere.
 */
export function standardPageCommands(route) {
  const to = getStandardPage(route)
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
