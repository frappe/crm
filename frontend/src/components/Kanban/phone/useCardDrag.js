import { useLongPress } from '@/composables/useLongPress'
import { inject, onBeforeUnmount, ref } from 'vue'

const TAB_HOVER_MS = 250
const EDGE_PX = 28
const EDGE_MS = 500

/**
 * A long-press (touch or pen) lifts a kanban card; moving first is a scroll or a swipe.
 * While lifted, the card follows the finger, a hovered stage tab opens its
 * stage, the screen edges turn the page, and letting go drops it.
 */
export function useCardDrag({
  root,
  pager,
  getPage,
  goTo,
  stageIndex,
  onDrop,
}) {
  const cancelPull = inject('cancelPull', () => {})
  const drag = ref(null)
  const overStage = ref('')
  let pressed = null
  let hoverTimer = 0
  let edgeTimer = 0

  // a long-press in the cards' pager lifts the card whose pointerdown started it
  useLongPress(pager, (event) => {
    if (event === pressed?.event) lift(pressed.record)
  })

  function press(event, record) {
    if (event.button !== 0) return
    pressed = { event, record }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', release, { once: true })
    window.addEventListener('pointercancel', release, { once: true })
  }

  function lift(record) {
    const { clientX, clientY } = pressed.event
    cancelPull()
    drag.value = { record, ...toRoot(clientX, clientY) }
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
    if (!drag.value) return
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
    for (const timer of [hoverTimer, edgeTimer]) clearTimeout(timer)
    edgeTimer = 0
    pressed = null
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', release)
    window.removeEventListener('pointercancel', release)
    window.removeEventListener('touchmove', blockScroll)
    if (!drag.value) return
    onDrop(drag.value.record, overStage.value)
    drag.value = null
    overStage.value = ''
  }

  onBeforeUnmount(release)

  // useLongPress swallows the click that ends a drop
  return { drag, overStage, press }
}
