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
    nextTick(() => whenDrawn(done))
  }
  router.afterEach(settle)
  router.onError(settle)
}

// The new page is captured once its record is drawn, so the animation does not
// end on a skeleton that then pops in. Polls on a timer: frames are paused
// until the transition's update is done.
const DRAW_TIMEOUT = 300

function whenDrawn(done) {
  const deadline = performance.now() + DRAW_TIMEOUT
  const check = () => {
    const surface = document.querySelector('.split-record-surface')
    const drawn = surface && !surface.querySelector('[data-split-skeleton]')
    if (drawn || performance.now() > deadline) done()
    else setTimeout(check, 16)
  }
  setTimeout(check, 0)
}

function canAnimate() {
  return (
    typeof document.startViewTransition === 'function' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}
