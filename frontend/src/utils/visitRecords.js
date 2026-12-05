// The visit records page is a wekona_china website page, not an SPA view.
// Kept in its own module so router.js does not import navigation.js (cycle).
export function visitRecordsUrl(search = '') {
  return '/crm-visit-records' + search
}
