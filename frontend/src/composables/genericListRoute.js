import { getFilterQuery, getQueryFilters } from '@/utils/genericListView'
import { watch } from 'vue'

/** A standard view's filters live in the URL: each change writes it, and Back reads it. */
export function syncFiltersWithRoute({ filters, setFilters, route, router }) {
  // the watchers run once more as the route leaves for another page
  const path = route.path
  const isOwnRoute = () => route.path === path && !route.query.view
  const isSame = (query) =>
    JSON.stringify(getFilterQuery(filters.value)) ===
    JSON.stringify(getFilterQuery(getQueryFilters(query)))
  watch(filters, () => {
    if (!isOwnRoute() || isSame(route.query)) return
    router.replace({ query: getFilterQuery(filters.value), hash: route.hash })
  })
  watch(
    () => route.query,
    (query) =>
      isOwnRoute() && !isSame(query) && setFilters(getQueryFilters(query)),
  )
}
