import { parseActivityHash } from '@/utils/activityHash'
import {
  getBuiltInPage,
  getDoctypeRoute,
  getRouteListDoctype,
  getRouteRecord,
} from '@/utils/doctypeRoutes'

export const SPLIT_VIEW_TYPE = 'split'

// the built-in list pages whose record page can be drawn in the pane
const SPLIT_BUILT_IN_PAGES = [
  'CRM Lead',
  'CRM Deal',
  'Contact',
  'CRM Organization',
]

/** Whether a doctype's list offers a split view: any on the generic pages does. */
export function supportsSplitView(doctype) {
  if (!doctype) return false
  return getBuiltInPage(doctype) ? SPLIT_BUILT_IN_PAGES.includes(doctype) : true
}

/**
 * The route to a doctype's split view with `name` open, or with nothing open.
 * Pass the current query to stay in the same saved view, and the current hash
 * to stay on the same tab. Null when the doctype has no split view.
 */
export function getSplitRoute(doctype, name = null, query = {}, hash = '') {
  if (!supportsSplitView(doctype)) return null
  const list = getDoctypeRoute(doctype, null, { viewType: SPLIT_VIEW_TYPE })
  if (!list) return null
  const { tab } = parseActivityHash(hash)
  return { ...withRecord(list, name), query, hash: tab ? `#${tab}` : '' }
}

// a generic doctype's route is a path; a built-in page's has a name and params
function withRecord(list, name) {
  if (name == null) return list
  if (list.path) {
    return { ...list, path: `${list.path}/${encodeURIComponent(name)}` }
  }
  return { ...list, params: { ...list.params, recordId: name } }
}

/** The record's own page, on the tab and in the saved view the split view shows. */
export function getFullPageRoute(doctype, name, route) {
  return {
    ...getDoctypeRoute(doctype, name),
    query: { view: route.query.view, viewType: route.params.viewType },
    hash: route.hash,
  }
}

/**
 * A split view is desktop-only: on a phone its URL shows the list, or the open
 * record's own page. Null when there is nothing to redirect.
 */
export function getPhoneSplitRedirect(to, doctype, isPhone) {
  if (!isPhone || to.params.viewType !== SPLIT_VIEW_TYPE) return null
  if (!supportsSplitView(doctype)) return null
  if (to.params.recordId) {
    const route = getFullPageRoute(doctype, to.params.recordId, to)
    if (!route.query.view) delete route.query.view
    return { ...route, replace: true }
  }
  return {
    name: to.name,
    params: { ...to.params, viewType: 'list', recordId: '' },
    query: to.query,
    replace: true,
  }
}

/**
 * Whether an open record changed in a way its rail row may show. A snapshot's
 * parts, such as `modified`, are undefined until they have loaded.
 */
export function hasRecordChanged(before, after) {
  return ['modified', 'assignees'].some(
    (part) => before[part] !== undefined && before[part] !== after[part],
  )
}

/** A list route's path without the record a split view has open. */
export function getListPath(route) {
  const { viewType, recordId } = route.params
  if (viewType !== SPLIT_VIEW_TYPE || !recordId) return route.path
  return route.path.slice(0, route.path.lastIndexOf('/'))
}

/**
 * A list page's router-view key. Opening another record in a split view keeps
 * the key, so the list stays mounted; any other view keeps the default key.
 */
export function getListPageKey(route) {
  const fullPath = route.fullPath.split('#')[0]
  return getListPath(route) + fullPath.slice(route.path.length)
}

/** Only a split view opens a record; any other view drops it from the URL. */
export function getStrayRecordRedirect(to) {
  const { viewType, recordId } = to.params
  if (!recordId || viewType === SPLIT_VIEW_TYPE) return null
  return {
    name: to.name,
    params: { ...to.params, recordId: '' },
    query: to.query,
    hash: to.hash,
    replace: true,
  }
}

/**
 * How a navigation between a split view's pane and the same record's own page
 * animates: 'expand', 'collapse', or null for any other navigation.
 */
export function getSplitTransition(to, from) {
  if (isPaneOf(from, to)) return 'expand'
  if (isPaneOf(to, from)) return 'collapse'
  return null
}

function isPaneOf(split, page) {
  const { viewType, recordId } = split.params || {}
  if (viewType !== SPLIT_VIEW_TYPE || !recordId) return false
  const doctype = getRouteListDoctype(split)
  const record = getRouteRecord(page)
  return (
    supportsSplitView(doctype) &&
    record?.doctype === doctype &&
    record.name === recordId
  )
}

// the doctypes CRM ships linked tabs for; their counts are worth the queries
const COUNTED_IN_PANE = ['Contact', 'CRM Organization']

/**
 * Whether a record's linked list tabs show their counts. A count loads the
 * list, so in a split view's pane any other doctype loads a list on its tab.
 */
export function hasLinkedTabCounts(doctype, embedded) {
  return !embedded || COUNTED_IN_PANE.includes(doctype)
}

/**
 * The crumb that leads a record's own page back to the split view it was
 * opened from, with the record still open. `query` is the record page's.
 */
export function getSplitCrumb(doctype, name, query = {}) {
  if (query.viewType !== SPLIT_VIEW_TYPE) return null
  const route = getSplitRoute(
    doctype,
    name,
    query.view ? { view: query.view } : {},
  )
  return route && { route }
}
