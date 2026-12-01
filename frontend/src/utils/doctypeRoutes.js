// Doctypes with a built-in page; they open there, and their generic URL redirects there.
// The server lists the same doctypes in crm.api.generic_pages.BUILT_IN_PAGE_DOCTYPES.
// CRM Organization has moved: its routes render the generic pages under their old
// names, and its saved views keep `list` as their route_name.
export const BUILT_IN_PAGES = {
  'CRM Lead': { list: 'Leads', form: 'Lead', param: 'leadId' },
  'CRM Deal': { list: 'Deals', form: 'Deal', param: 'dealId' },
  Contact: { list: 'Contacts', form: 'Contact', param: 'contactId' },
  'CRM Organization': {
    list: 'Organizations',
    form: 'Organization',
    param: 'organizationId',
  },
  'FCRM Note': { list: 'Notes' },
  'CRM Task': { list: 'Tasks' },
  'CRM Call Log': { list: 'Call Logs' },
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

export const STANDARD_VIEW_TYPES = ['list', 'kanban', 'group_by']

// First path words of CRM's own routes, such as "dashboard". Pages keep these
// words, so a doctype whose slug is one of them opens under /app/<slug>.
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

/**
 * The route to a doctype's list, or to one record when `name` is given.
 * A doctype with a built-in page gets that page; any other its generic page.
 * Returns null when the doctype does not open in CRM.
 */
export function getDoctypeRoute(doctype, name = null, { viewType, view } = {}) {
  const query = view ? { view } : {}
  const page = getBuiltInPage(doctype)
  if (page) {
    if (name != null && page.form) {
      return { name: page.form, params: { [page.param]: name } }
    }
    const params = viewType ? { viewType } : {}
    return { name: page.list, params, query }
  }

  const slug = getDoctypeSlug(doctype)
  if (!slug) return null
  const base = isPageWord(slug) ? `/app/${slug}` : `/${slug}`
  if (name != null) return { path: `${base}/${encodeURIComponent(name)}` }
  // with no view type, the router picks the user's default
  return { path: viewType ? `${base}/view/${viewType}` : base, query }
}

export function getDoctypeFromSlug(slug) {
  const slugs = window.doctype_slugs || {}
  return Object.hasOwn(slugs, slug) ? slugs[slug] : null
}

export function getDoctypeSlug(doctype) {
  const slugs = window.doctype_slugs || {}
  return Object.keys(slugs).find((slug) => slugs[slug] === doctype) || null
}
