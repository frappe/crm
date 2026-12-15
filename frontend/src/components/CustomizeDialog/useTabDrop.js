import { onBeforeUnmount, ref } from 'vue'

// how long a dragged item rests on a tab's name before that tab opens, and
// how far the pointer may drift while resting; passing over opens nothing
const REST_MS = 600
const REST_PX = 6

/**
 * A field or section dragged onto a tab's name in the tab row: while the
 * pointer is over a `[data-tab-name]`, `target` is that tab's name and the
 * body has `customize-over-tab` (customizeDrag.css); when the pointer rests
 * there (not when it passes over) `open(tabName)` opens the tab, so the drag goes on into its sections. A
 * release on a tab's name calls `drop(item, tabName)` instead of the list's
 * own move; any other release calls `land(item)`. Esc calls neither.
 * Bind `start` and `end` to the drag of every list that can reach a tab.
 */
export function useTabDrop({ open, drop, land }) {
  const target = ref(null)
  let isCancelled = false
  let timer = null
  let restAt = null

  function onPointerMove(event) {
    const element = document.elementFromPoint(event.clientX, event.clientY)
    const name = element?.closest?.('[data-tab-name]')?.dataset.tabName ?? null
    if (name !== target.value) {
      target.value = name
      document.body.classList.toggle('customize-over-tab', Boolean(name))
    } else if (!name || isResting(event)) return
    clearTimeout(timer)
    restAt = { x: event.clientX, y: event.clientY }
    if (name) timer = setTimeout(() => open(name), REST_MS)
  }

  const isResting = (event) =>
    Math.hypot(event.clientX - restAt.x, event.clientY - restAt.y) <= REST_PX

  function onKeydown(event) {
    if (event.key === 'Escape') isCancelled = true
  }

  function stop() {
    clearTimeout(timer)
    document.body.classList.remove('customize-over-tab')
    document.removeEventListener('pointermove', onPointerMove, true)
    window.removeEventListener('keydown', onKeydown, true)
  }
  onBeforeUnmount(stop)

  return {
    target,
    start() {
      isCancelled = false
      target.value = null
      document.addEventListener('pointermove', onPointerMove, true)
      window.addEventListener('keydown', onKeydown, true)
    },
    end(event) {
      stop()
      const tabName = target.value
      target.value = null
      if (isCancelled || !event?.item) return
      if (tabName) drop(event.item, tabName)
      else land?.(event.item)
    },
  }
}
