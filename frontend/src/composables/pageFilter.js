import { useBriefFilter } from '@/composables/briefFilter'
import {
  PAGE_FILTER_QUERY_KEYS,
  getPageFilterLabel,
  getPageQueryFilters,
  withoutPageFilterQuery,
} from '@/utils/pageFilter'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

/**
 * The filters a link to this list page brought in its URL (utils/pageFilter),
 * with the chip that names them. `ready` is false while the Brief's records
 * load, so the list never shows every record first. `queryKeys` are the URL
 * keys that hold them. `getLabeler()` gives the list script's
 * `pageFilterLabel(filters)`, which may name a link's filters on the chip.
 */
export function usePageFilter(getLabeler = () => null) {
  const route = useRoute()
  const router = useRouter()
  const brief = useBriefFilter()

  const filters = computed(() => ({
    ...getPageQueryFilters(route.query),
    ...brief.filters.value,
  }))
  const label = computed(() =>
    getPageFilterLabel(route.query, brief.label.value, getLabeler()),
  )

  function clear() {
    router.replace({ query: withoutPageFilterQuery(route.query) })
  }

  return {
    filters,
    label,
    ready: brief.ready,
    clear,
    queryKeys: PAGE_FILTER_QUERY_KEYS,
  }
}
