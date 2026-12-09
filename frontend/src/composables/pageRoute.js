import { recordDialog } from '@/utils/recordDialog'
import { computed, provide, shallowReactive } from 'vue'
import { START_LOCATION, routeLocationKey, useRouter } from 'vue-router'

/**
 * The route of the page on screen: under a record dialog, the page it opened
 * over, not the dialog's address. It is what `useRoute()` returns below the
 * caller, so that page and the sidebar never see the dialog's route.
 */
export function usePageRoute() {
  const router = useRouter()
  const pageRoute = computed(
    () => recordDialog.value?.under || router.currentRoute.value,
  )
  const route = {}
  for (const key of Object.keys(START_LOCATION)) {
    Object.defineProperty(route, key, {
      get: () => pageRoute.value[key],
      enumerable: true,
    })
  }
  provide(routeLocationKey, shallowReactive(route))
  return pageRoute
}
