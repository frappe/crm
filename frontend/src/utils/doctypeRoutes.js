// Doctypes with a hand-built page; they open there, and their generic URL redirects there.
// The server lists the same doctypes in crm.api.generic_pages.BUILT_IN_PAGE_DOCTYPES.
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

export const STANDARD_VIEW_TYPES = ['list', 'kanban', 'group_by']

/**
 * The route to a doctype's list, or to one record when `name` is given.
 * A doctype with a built-in page gets that page; any other its generic page.
 * Returns null when the doctype does not open in CRM.
 */
export function getDoctypeRoute(doctype, name = null, { viewType, view } = {}) {
  const query = view ? { view } : {}
  const page = Object.hasOwn(BUILT_IN_PAGES, doctype) && BUILT_IN_PAGES[doctype]
  if (page) {
    if (name != null && page.form) {
      return { name: page.form, params: { [page.param]: name } }
    }
    return listRoute(page.list, {}, viewType, query)
  }

  const slug = getDoctypeSlug(doctype)
  if (!slug) return null
  if (name != null) {
    return { name: 'Generic Record', params: { slug, name: String(name) } }
  }
  return listRoute('Generic List', { slug }, viewType, query)
}

export function getDoctypeFromSlug(slug) {
  const slugs = window.doctype_slugs || {}
  return Object.hasOwn(slugs, slug) ? slugs[slug] : null
}

export function getDoctypeSlug(doctype) {
  const slugs = window.doctype_slugs || {}
  return Object.keys(slugs).find((slug) => slugs[slug] === doctype) || null
}

function listRoute(routeName, params, viewType, query) {
  if (!viewType) return { name: routeName, params, query }
  return { name: routeName, params: { ...params, viewType }, query }
}
