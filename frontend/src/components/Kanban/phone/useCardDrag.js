import { inject, onBeforeUnmount, ref } from 'vue'

const PRESS_MS = 400
const SLOP_PX = 8
const TAB_HOVER_MS = 250
const EDGE_PX = 28
const EDGE_MS = 500

/**
 * A long press lifts a kanban card; moving first is a scroll or a swipe.
 * While lifted, the card follows the finger, a hovered stage tab opens its
 * stage, the screen edges turn the page, and letting go drops it.
 */
export function useCardDrag({ root, getPage, goTo, stageIndex, onDrop }) {
  const cancelPull = inject('cancelPull', () => {})
  const drag = ref(null)
  const overStage = ref('')
  let start = { x: 0, y: 0 }
  let pressTimer = 0
  let hoverTimer = 0
  let edgeTimer = 0
  let justDropped = false

  function press(event, record) {
    if (event.button !== 0) return
    start = { x: event.clientX, y: event.clientY }
    clearTimeout(pressTimer)
    pressTimer = setTimeout(() => lift(record), PRESS_MS)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', release, { once: true })
    window.addEventListener('pointercancel', release, { once: true })
  }

  function lift(record) {
    cancelPull()
    drag.value = { record, ...toRoot(start.x, start.y) }
    window.addEventListener('touchmove', blockScroll, { passive: false })
    navigator.vibrate?.(10)
  }

  function toRoot(x, y) {
    const box = root.value.getBoundingClientRect()
    return { x: x - box.left, y: y - box.top, width: box.width }
  }

  function blockScroll(event) {
    if (drag.value && event.cancelable) event.preventDefault()
  }

  function move(event) {
    if (!drag.value) {
      const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y)
      if (moved > SLOP_PX) clearTimeout(pressTimer)
      return
    }
    Object.assign(drag.value, toRoot(event.clientX, event.clientY))
    const tab = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest('[data-stage]')
    hoverTab(tab?.dataset.stage || '')
    turnAtEdge()
  }

  function hoverTab(stage) {
    if (stage === overStage.value) return
    overStage.value = stage
    clearTimeout(hoverTimer)
    const index = stageIndex(stage)
    if (index >= 0 && index !== getPage()) {
      hoverTimer = setTimeout(() => goTo(index), TAB_HOVER_MS)
    }
  }

  function turnAtEdge() {
    const { x, width } = drag.value
    const edge = x < EDGE_PX ? -1 : x > width - EDGE_PX ? 1 : 0
    if (!edge) {
      clearTimeout(edgeTimer)
      edgeTimer = 0
    } else if (!edgeTimer) {
      edgeTimer = setTimeout(() => {
        edgeTimer = 0
        goTo(getPage() + edge)
      }, EDGE_MS)
    }
  }

  function release() {
    for (const timer of [pressTimer, hoverTimer, edgeTimer]) clearTimeout(timer)
    edgeTimer = 0
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', release)
    window.removeEventListener('pointercancel', release)
    window.removeEventListener('touchmove', blockScroll)
    if (!drag.value) return
    onDrop(drag.value.record, overStage.value)
    drag.value = null
    overStage.value = ''
    justDropped = true
    setTimeout(() => (justDropped = false), 0)
  }

  // the click that ends a drop must not also open the card
  function swallowClick(event) {
    if (!justDropped) return
    event.preventDefault()
    event.stopPropagation()
  }

  onBeforeUnmount(release)

  return { drag, overStage, press, swallowClick }
}
