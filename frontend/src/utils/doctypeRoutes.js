import { VIEW_TYPES } from '@/pageFiles/views'

// Doctypes with a hand-built page; they open there, and their generic URL redirects there.
// The server reads their paths from crm/api/page_routes.json; tests pin it here.
// Contact and CRM Organization have moved: their routes render the generic pages under
// their old names, and their saved views keep `list` as their route_name.
export const BUILT_IN_PAGES = {
  'CRM Lead': { list: 'Leads', form: 'Lead', param: 'leadId' },
  'CRM Deal': { list: 'Deals', form: 'Deal', param: 'dealId' },
  Contact: { list: 'Contacts', form: 'Contact', param: 'contactId' },
  'CRM Organization': {
    list: 'Organizations',
    form: 'Organization',
    param: 'organizationId',
  },
  // their records open in a dialog over the page (their views.json); `fullPage`
  // is the route of a record's full page
  'FCRM Note': {
    list: 'Notes',
    form: 'Note',
    param: 'noteId',
    fullPage: 'Note Page',
  },
  'CRM Task': {
    list: 'Tasks',
    form: 'Task',
    param: 'taskId',
    fullPage: 'Task Page',
  },
  'CRM Call Log': {
    list: 'Call Logs',
    form: 'Call Log',
    param: 'callLogId',
    fullPage: 'Call Log Page',
  },
  'Data Import': {
    list: 'Data Imports',
    form: 'DataImport',
    param: 'importName',
  },
}

/** A doctype's entry in BUILT_IN_PAGES, or null. */
export function getBuiltInPage(doctype) {
  return Object.hasOwn(BUILT_IN_PAGES, doctype) ? BUILT_IN_PAGES[doctype] : null
}

/** What a doctype's pages call it: a moved built-in page keeps its page's name, such as Organizations. */
export function getDoctypeLabel(doctype) {
  return __(getBuiltInPage(doctype)?.list || doctype)
}

/** One record's name for a doctype in a sentence, such as "Lead" for CRM Lead or "Note" for FCRM Note. */
export function getDoctypeNoun(doctype) {
  return __(doctype.replace(/^F?CRM /, ''))
}

// the view types a list URL may name; cards shows only where a views.json lists it
export const STANDARD_VIEW_TYPES = VIEW_TYPES

// First path words of CRM's own routes, such as "dashboard". Pages keep these
// words, so a doctype whose slug is one of them opens under /app/<slug>.
// crm/api/page_routes.json holds the server's copy; tests pin it to the router.
let pageWords = new Set()

export function setPageRoutes(routes) {
  const paths = routes.flatMap((route) =>
    [route.path, route.alias ?? []].flat(),
  )
  pageWords = new Set(
    paths
      .map((path) => path.split('/')[1])
      .filter((word) => word && !word.startsWith(':')),
  )
}

export function isPageWord(slug) {
  return pageWords.has(slug)
}

/** The query key that draws a doctype's standard page though an app's page replaces it. */
export const STANDARD_PAGE_QUERY = 'standard'

/**
 * The route to a doctype's list, or to one record when `name` is given.
 * A doctype with a built-in page gets that page; any other its generic page.
 * `standard`: the standard page, though an app's page replaces it
 * (pageFiles/pages.js). Returns null when the doctype does not open in CRM.
 */
export function getDoctypeRoute(
  doctype,
  name = null,
  { viewType, view, standard = false } = {},
) {
  const route = getPageRoute(doctype, name, { viewType, view })
  return route && standard ? getStandardRoute(route) : route
}

/** `route` with `?standard=1`: its standard page, though an app's page replaces it. */
export function getStandardRoute(route) {
  return { ...route, query: { ...route.query, [STANDARD_PAGE_QUERY]: '1' } }
}

function getPageRoute(doctype, name, { viewType, view }) {
  if (name != null) return getRecordRoute(doctype, name, { viewType, view })
  const query = view ? { view } : {}
  const page = getBuiltInPage(doctype)
  if (page) {
    const params = viewType ? { viewType } : {}
    return { name: page.list, params, query }
  }
  const base = getDoctypeBase(doctype)
  if (!base) return null
  // with no view type, the router picks the user's default
  return { path: viewType ? `${base}/view/${viewType}` : base, query }
}

/**
 * `viewType` and `view` name the list the record is opened from; its page's
 * breadcrumbs lead back there. A dialog record opens over that list, so keeps none.
 */
function getRecordRoute(doctype, name, { viewType, view }) {
  const page = getBuiltInPage(doctype)
  const base = page ? null : getDoctypeBase(doctype)
  const route = page
    ? { name: page.form, params: { [page.param]: name } }
    : base && { path: `${base}/${encodeURIComponent(name)}` }
  if (!route || !viewType || page?.fullPage) return route
  return { ...route, query: { viewType, ...(view && { view: String(view) }) } }
}

function getDoctypeBase(doctype) {
  const slug = getDoctypeSlug(doctype)
  if (!slug) return null
  return isPageWord(slug) ? `/app/${slug}` : `/${slug}`
}

/** The route to a record's full page, for a doctype whose record opens in a dialog; else null. */
export function getFullPageRoute(doctype, name) {
  const page = getBuiltInPage(doctype)
  if (!page?.fullPage) return null
  return { name: page.fullPage, params: { [page.param]: name } }
}

export function getDoctypeFromSlug(slug) {
  const slugs = window.doctype_slugs || {}
  return Object.hasOwn(slugs, slug) ? slugs[slug] : null
}

// the server's slug rule: lowercase, spaces become hyphens
export function getDoctypeSlug(doctype) {
  const slug = doctype.toLowerCase().replaceAll(' ', '-')
  return getDoctypeFromSlug(slug) === doctype ? slug : null
}

/**
 * The record a route opens, as { doctype, name }, on a built-in record page or
 * a generic one. Null for any other route.
 */
export function getRouteRecord(route) {
  if (route.name === 'Generic Record') {
    const doctype = getDoctypeFromSlug(route.params.slug)
    return doctype ? { doctype, name: route.params.name } : null
  }
  const doctype = Object.keys(BUILT_IN_PAGES).find(
    (doctype) => BUILT_IN_PAGES[doctype].form === route.name,
  )
  const name = doctype && route.params[BUILT_IN_PAGES[doctype].param]
  return name ? { doctype, name } : null
}

/** The doctype a list route shows, built-in or generic; null for any other route. */
export function getListDoctype(route) {
  if (route.name === 'Generic List') {
    return getDoctypeFromSlug(route.params.slug)
  }
  const doctype = Object.keys(BUILT_IN_PAGES).find(
    (doctype) => BUILT_IN_PAGES[doctype].list === route.name,
  )
  return doctype || null
}

/**
 * The route to the record a Link or Dynamic Link field's value points to.
 * Null when the field is empty or its doctype does not open in CRM.
 */
export function getLinkedRecordRoute(field, doc) {
  const value = doc[field.fieldname]
  if (!value || !['Link', 'Dynamic Link'].includes(field.fieldtype)) return null
  const doctype =
    field.fieldtype === 'Link' ? field.options : doc[field.options]
  return doctype ? getDoctypeRoute(doctype, value) : null
}
