import { onBeforeUnmount } from 'vue'
import {
  useRouter,
  isNavigationFailure,
  NavigationFailureType,
} from 'vue-router'

/**
 * Calls `close` once a navigation lands, and when a tap targets the page already
 * open. It waits for the router's own history entry, so the sheet's Back entry unwinds
 * beneath it, and ignores Back popping a sheet's entry on the same URL.
 */
export function useCloseOnNavigation(close) {
  const router = useRouter()
  const stop = router.afterEach((to, from, failure) => {
    const isDuplicate = isNavigationFailure(
      failure,
      NavigationFailureType.duplicated,
    )
    if (isDuplicate || (!failure && to.fullPath !== from.fullPath)) close()
  })
  onBeforeUnmount(stop)
}
