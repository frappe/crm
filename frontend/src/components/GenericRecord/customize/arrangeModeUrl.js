import { watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

/** The query value that opens a record page in Arrange page mode: `?mode=arrange`. */
export const ARRANGE_MODE = 'arrange'

/**
 * A page URL as the app keys its view: `fullPath` without the hash and
 * without `mode=arrange`, so opening or leaving Arrange page keeps the
 * record page mounted, with its state, as useArrangeModeUrl expects.
 */
export function getViewPath(fullPath) {
  const url = new URL(fullPath, 'http://page')
  if (url.searchParams.get('mode') === ARRANGE_MODE)
    url.searchParams.delete('mode')
  return url.pathname + url.search
}

/** `query` with `mode=arrange` added or taken out; every other param stays. */
export function getModeQuery(query, isOn) {
  const { mode, ...rest } = query
  if (isOn) return { ...rest, mode: ARRANGE_MODE }
  return mode === undefined ? query : rest
}

/**
 * Keeps Arrange page mode and the record page's URL in step, so a link or a
 * refresh opens the mode. `?mode=arrange` opens it once `isReady()`, or is
 * dropped when `canOpen()` is false (not a System Manager, or a phone). The
 * mode writes the param when it opens and takes it out when it closes, with
 * `router.replace`, so neither adds a history entry. A URL that loses the
 * param while the mode is open (Back) calls `leave(onKeep)`; `onKeep` puts
 * the param back when the user keeps editing. `requestOpen()` writes the
 * param, so the mode opens as a link would, once the page is ready.
 */
export function useArrangeModeUrl({ isOpen, canOpen, isReady, open, leave }) {
  const route = useRoute()
  const router = useRouter()
  const isAsked = () => route.query.mode === ARRANGE_MODE

  function setMode(isOn) {
    if (isAsked() === isOn) return
    router.replace({ query: getModeQuery(route.query, isOn), hash: route.hash })
  }

  watch(
    () => isAsked() && isReady(),
    async (isDue) => {
      if (!isDue || isOpen()) return
      if (canOpen()) await open()
      if (!isOpen()) setMode(false)
    },
    { immediate: true },
  )
  watch(isOpen, (isOn) => setMode(isOn))
  watch(isAsked, (asked) => {
    if (!asked && isOpen()) leave(() => setMode(true))
  })

  return { requestOpen: () => setMode(true) }
}
