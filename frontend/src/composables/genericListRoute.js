import { getFilterQuery, getQueryFilters } from '@/utils/genericListView'
import { watch } from 'vue'

/**
 * A standard view shows its filters in the URL: each change writes it, and Back
 * reads it. A link with no filters (the sidebar) keeps the shown ones. The
 * `pageQueryKeys` in the URL hold a page filter; they stay.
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
  const writeQuery = () => {
    const kept = pageQueryKeys.filter((key) => key in route.query)
    const query = {
      ...Object.fromEntries(kept.map((key) => [key, route.query[key]])),
      ...getFilterQuery(filters.value),
    }
    router.replace({ query, hash: route.hash })
  }
  watch(filters, () => isOwnRoute() && !isSame(route.query) && writeQuery())
  watch(
    () => route.query,
    (query) => {
      if (!isOwnRoute() || isSame(query)) return
      const queryFilters = getFilters(query)
      if (Object.keys(queryFilters).length) setFilters(queryFilters)
      else writeQuery()
    },
  )
}
