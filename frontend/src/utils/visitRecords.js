export const DEFAULT_VISIT_PAGE_SIZE = 50

export const FOLLOW_UP_TYPES = ['电话', '拜访', '微信', '邮件', '会议', '其他']

export const DEFAULT_VISIT_KINDS = [...FOLLOW_UP_TYPES, '通话']

// Routes that exist in this front-end. A reference type missing here must not
// be guessed; the row then just renders as plain text.
const REFERENCE_ROUTES = {
  'CRM Deal': { name: 'Deal', param: 'dealId' },
  'CRM Organization': { name: 'Organization', param: 'organizationId' },
  Contact: { name: 'Contact', param: 'contactId' },
}

function referenceRoute(doctype, docname) {
  if (!doctype || !docname) return null
  const route = REFERENCE_ROUTES[doctype]
  if (!route) return null
  return { name: route.name, params: { [route.param]: docname } }
}

function firstQueryValue(value) {
  if (Array.isArray(value)) return String(value[0] || '').trim()
  if (value == null) return ''
  return String(value).trim()
}

export function parseVisitQuery(query = {}) {
  return {
    keyword: firstQueryValue(query.q),
    kind: firstQueryValue(query.kind),
    fromDate: firstQueryValue(query.from),
    toDate: firstQueryValue(query.to),
    organization: firstQueryValue(query.organization),
  }
}

export function buildVisitQuery(filters = {}) {
  const query = {}
  const keyword = String(filters.keyword || '').trim()
  const kind = String(filters.kind || '').trim()
  const fromDate = String(filters.fromDate || '').trim()
  const toDate = String(filters.toDate || '').trim()
  const organization = String(filters.organization || '').trim()

  if (keyword) query.q = keyword
  if (kind) query.kind = kind
  if (fromDate) query.from = fromDate
  if (toDate) query.to = toDate
  if (organization) query.organization = organization
  return query
}

export function isSameVisitFilters(a = {}, b = {}) {
  return (
    String(a.keyword || '').trim() === String(b.keyword || '').trim() &&
    String(a.kind || '').trim() === String(b.kind || '').trim() &&
    String(a.fromDate || '').trim() === String(b.fromDate || '').trim() &&
    String(a.toDate || '').trim() === String(b.toDate || '').trim() &&
    String(a.organization || '').trim() === String(b.organization || '').trim()
  )
}

// A filter change writes its own query back with router.replace. That query
// must not count as a new load: only history navigation to different filters
// should reload the list.
export function shouldReloadVisitRecords(query = {}, filters = {}) {
  return !isSameVisitFilters(parseVisitQuery(query), filters)
}

export function buildVisitRowLinks(row) {
  return {
    organization: referenceRoute('CRM Organization', row?.organization),
    contact:
      row?.source !== 'call_log'
        ? referenceRoute('Contact', row?.contact)
        : null,
    deal: referenceRoute('CRM Deal', row?.deal),
  }
}

export function formatVisitDetail(value) {
  if (!value) return ''
  return String(value)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

export function formatDateTimeForFrappe(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  const normalized = text.replace('T', ' ')
  return normalized.length === 16 ? `${normalized}:00` : normalized
}

export function getLocalTodayDate(now = new Date()) {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
