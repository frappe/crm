import { preloadLayout } from '@/components/Layouts/layouts'
import { sessionStore } from '@/stores/session'
import { endStartup, failStartup, rememberSidebar } from '@/utils/startup'
import { useEventListener } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

// these draw without the app shell
const BARE_PAGES = ['Not Permitted', 'Setup']

/** Loads the shell next to the first page, and lifts the skeleton once both are drawn. */
export function useStartup() {
  const route = useRoute()
  const session = sessionStore()

  const isLayoutLoaded = ref(false)
  preloadLayout(window.innerWidth).then(
    () => (isLayoutLoaded.value = true),
    failStartup,
  )

  const isDrawn = computed(
    () =>
      BARE_PAGES.includes(route.name) ||
      Boolean(session.isLoggedIn && route.name && isLayoutLoaded.value),
  )
  watch(isDrawn, (drawn) => drawn && endStartup(), { flush: 'post' })

  useEventListener(window, 'pagehide', rememberSidebar)

  return { isLayoutLoaded }
}
