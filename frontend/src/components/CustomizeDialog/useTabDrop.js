import { onBeforeUnmount, ref } from 'vue'

/**
 * A section dragged onto a tab's name in the tab row: while the pointer is
 * over a `[data-tab-name]`, `target` is that tab's name; a release there calls
 * `onDrop(sectionName, tabName)` instead of reordering, and the body has
 * `customize-over-tab` (customizeDrag.css). Esc drops nothing.
 * Bind `start` and `end` to the section list's drag.
 */
export function useTabDrop(onDrop) {
  const target = ref(null)
  let isCancelled = false

  function onPointerMove(event) {
    const element = document.elementFromPoint(event.clientX, event.clientY)
    target.value =
      element?.closest?.('[data-tab-name]')?.dataset.tabName ?? null
    document.body.classList.toggle('customize-over-tab', Boolean(target.value))
  }

  function onKeydown(event) {
    if (event.key === 'Escape') isCancelled = true
  }

  function stop() {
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
      const sectionName = event?.item?.dataset.sectionName
      if (tabName && sectionName && !isCancelled) onDrop(sectionName, tabName)
    },
  }
}
