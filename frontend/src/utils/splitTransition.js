import { getSplitTransition } from '@/utils/splitView'
import { nextTick } from 'vue'

/**
 * Animates between a split view's pane and the record's own page with a view
 * transition: the pane grows into the page, and the page shrinks back.
 */
export function useSplitTransition(router) {
  let rendered = null

  router.beforeResolve((to, from) => {
    const kind = getSplitTransition(to, from)
    if (!kind || !canAnimate()) return
    const root = document.documentElement
    root.dataset.splitTransition = kind
    return new Promise((navigate) => {
      const transition = document.startViewTransition(() => {
        navigate()
        return new Promise((done) => (rendered = done))
      })
      transition.finished.finally(() => delete root.dataset.splitTransition)
    })
  })

  const settle = () => {
    if (!rendered) return
    const done = rendered
    rendered = null
    // after the render and the new page's teleported header; a timer, because
    // frames are paused until the transition's update is done
    nextTick(() => setTimeout(done, 0))
  }
  router.afterEach(settle)
  router.onError(settle)
}

function canAnimate() {
  return (
    typeof document.startViewTransition === 'function' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}
