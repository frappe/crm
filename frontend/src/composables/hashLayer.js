import router from '@/router'
import { computed } from 'vue'

/**
 * A layer over the page that lives in the URL hash of any route, as Search and
 * Breakdown do: opening pushes the hash, so the link opens it and Back closes it.
 * `isOpen` reads the hash; setting it opens or closes the layer. `matches` tells
 * the layer's hashes, for a layer whose hash also names what it shows.
 * `closedHash(current)` is the hash a close leaves when the layer came with the
 * page (a link or a reload) and nothing opened it: none, unless it says.
 * `replace`: opening replaces the entry instead, so Back never steps through
 * the layer, and a close always leaves `closedHash`.
 */
export function createHashLayer(
  hash,
  matches = (current) => current === hash,
  { closedHash = () => '', replace = false } = {},
) {
  const openerKey = `${hash.slice(1)}Opener`
  let closing = null

  const isOpen = computed({
    get: () => matches(router.currentRoute.value.hash),
    set: (open) => (open ? openLayer() : closeLayer()),
  })

  /** Opens the layer at `target`, one of its hashes; resolves once it is in the URL. */
  async function openLayer(target = hash) {
    if (isOpen.value) return
    const { path, query } = router.currentRoute.value
    if (replace) return router.replace({ path, query, hash: target })
    // the entry that opened the layer, so closing returns there
    const state = { [openerKey]: window.history.state?.position ?? null }
    await router.push({ path, query, hash: target, state })
  }

  /**
   * Closes the layer; the route under it stays as it is. Resolves once the URL
   * has left the hash, so what runs next reads the route under it.
   */
  function closeLayer() {
    if (!isOpen.value) return Promise.resolve()
    closing ??= leaveHash().finally(() => (closing = null))
    return closing
  }

  function leaveHash() {
    const { position, backClose } = window.history.state || {}
    const opener = window.history.state?.[openerKey]
    // going back, not forward, so a later Back does not reopen the layer; a
    // phone layer over it has its own entries above
    if (opener != null && position > opener) {
      const left = nextNavigation()
      router.go(opener - position - (backClose?.length || 0))
      return left
    }
    const { path, query, hash: current } = router.currentRoute.value
    const state = { [openerKey]: null, backClose: null }
    return router.replace({ path, query, hash: closedHash(current), state })
  }

  return {
    isOpen,
    open: openLayer,
    close: closeLayer,
    /** True from a close until the URL has left the hash. */
    isClosing: () => closing !== null,
  }
}

function nextNavigation() {
  return new Promise((resolve) => {
    const stop = router.afterEach(() => (stop(), resolve()))
  })
}
