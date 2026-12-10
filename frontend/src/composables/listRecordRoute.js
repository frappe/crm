import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { inject, provide } from 'vue'

const LIST_VIEW = Symbol('listView')

/** A list page names its view, so the records it opens lead back to it. */
export function provideListView(viewType, view) {
  provide(LIST_VIEW, { viewType, view })
}

/**
 * The route to a record a list shows. Under a list page it names that page's
 * view, which the record page's breadcrumbs lead back to; elsewhere, as a
 * record's linked list, it is the record's plain route.
 */
export function useRecordRoute() {
  const listView = inject(LIST_VIEW, {})
  return (doctype, name) => getDoctypeRoute(doctype, name, listView)
}

/**
 * The list view a record page was opened from, as { viewType, view } from the
 * query a list's record route gives it; { viewType: null } when from elsewhere.
 */
export function getListViewOrigin(query) {
  const view = query.view || null
  return { viewType: query.viewType || (view ? 'list' : null), view }
}
