import PieceLoadError from './pieces/PieceLoadError.vue'
import PieceLoading from './pieces/PieceLoading.vue'
import { defineAsyncComponent, defineComponent, h, provide, ref } from 'vue'

/*
 * A piece in a chunk of its own. While the chunk loads, a skeleton `height` px
 * tall (the piece's first frame) holds its place; a failed load shows one line
 * with Try again. A chunk that fails again is gone after a deploy: once the site
 * answers, the page reloads, and the setup carries on at the same step, as on any
 * reload. A site that is down keeps the line, so Try again works when it is back.
 */
export function definePiece(loader, { height = 92 } = {}) {
  let failures = 0
  const Piece = defineAsyncComponent({
    loader: async () => {
      try {
        const module = await loader()
        failures = 0
        return module
      } catch (error) {
        failures += 1
        if (failures > 1 && (await isSiteUp())) return reloadPage()
        throw error
      }
    },
    loadingComponent: { render: () => h(PieceLoading, { height }) },
    errorComponent: PieceLoadError,
    // the skeleton holds the space at once and fades in late, so a fast load never flashes it
    delay: 0,
    timeout: 15000,
  })

  return defineComponent({
    name: 'FlowSetupPiece',
    setup() {
      // a new instance loads the chunk again: Vue drops a failed request
      const attempt = ref(0)
      provide('retryPiece', () => (attempt.value += 1))
      return () => h(Piece, { key: attempt.value })
    },
  })
}

async function isSiteUp() {
  try {
    const response = await fetch('/api/method/ping', { cache: 'no-store' })
    return response.ok
  } catch {
    return false
  }
}

// the skeleton stays up while the page reloads
function reloadPage() {
  window.location.reload()
  return new Promise(() => {})
}
