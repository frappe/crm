// The visit records page is a wekona_china website page, not an SPA view.
// Kept in its own module so router.js does not import navigation.js (cycle).

// Redirect-only routes cannot be landing pages: the visits page's "返回 CRM"
// link points at /crm and would bounce the user straight back.
// Keep in sync with the `external` flag in utils/navigation.js.
const REDIRECT_ONLY_ROUTES = new Set(['VisitRecords'])

// Filters the visits page understands; anything else (e.g. a list `view`)
// belongs to the page we are leaving and must not leak into the URL.
const PASSTHROUGH_KEYS = ['organization', 'q', 'kind', 'from', 'to']

export function isRedirectOnlyRoute(name) {
  return REDIRECT_ONLY_ROUTES.has(name)
}

export function visitRecordsUrl(query = {}) {
  const params = new URLSearchParams()
  for (const key of PASSTHROUGH_KEYS) {
    const value = Array.isArray(query[key]) ? query[key][0] : query[key]
    if (value !== undefined && value !== null && value !== '') {
      params.set(key, value)
    }
  }
  const search = params.toString()
  return '/crm-visit-records' + (search ? `?${search}` : '')
}
