import { getFilterQuery, getQueryFilters } from '@/utils/genericListView'
import { watch } from 'vue'

/**
 * A standard view shows its filters in the URL: each change writes it, and Back
 * reads it. A link with no filters (the sidebar) keeps the shown ones.
 */
export function syncFiltersWithRoute({ filters, setFilters, route, router }) {
  // the watchers run once more as the route leaves for another page
  const path = route.path
  const isOwnRoute = () => route.path === path && !route.query.view
  const isSame = (query) =>
    JSON.stringify(getFilterQuery(filters.value)) ===
    JSON.stringify(getFilterQuery(getQueryFilters(query)))
  const writeQuery = () =>
    router.replace({ query: getFilterQuery(filters.value), hash: route.hash })
  watch(filters, () => isOwnRoute() && !isSame(route.query) && writeQuery())
  watch(
    () => route.query,
    (query) => {
      if (!isOwnRoute() || isSame(query)) return
      const queryFilters = getQueryFilters(query)
      if (Object.keys(queryFilters).length) setFilters(queryFilters)
      else writeQuery()
    },
  )
}
