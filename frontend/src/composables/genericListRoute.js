import { getFilterQuery, getQueryFilters } from '@/utils/genericListView'
import { watch } from 'vue'

/**
 * A standard view's filters live in the URL: each change writes it, and Back
 * reads it. The `pageQueryKeys` in the URL hold a page filter; they stay.
 */
export function syncFiltersWithRoute({
  filters,
  setFilters,
  route,
  router,
  pageQueryKeys = [],
}) {
  // the watchers run once more as the route leaves for another page
  const path = route.path
  const isOwnRoute = () => route.path === path && !route.query.view
  const getFilters = (query) => getQueryFilters(query, pageQueryKeys)
  const isSame = (query) =>
    JSON.stringify(getFilterQuery(filters.value)) ===
    JSON.stringify(getFilterQuery(getFilters(query)))
  watch(filters, () => {
    if (!isOwnRoute() || isSame(route.query)) return
    const kept = pageQueryKeys.filter((key) => key in route.query)
    const query = {
      ...Object.fromEntries(kept.map((key) => [key, route.query[key]])),
      ...getFilterQuery(filters.value),
    }
    router.replace({ query, hash: route.hash })
  })
  watch(
    () => route.query,
    (query) => isOwnRoute() && !isSame(query) && setFilters(getFilters(query)),
  )
}
