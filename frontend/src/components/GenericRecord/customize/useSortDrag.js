import { onBeforeUnmount } from 'vue'
import './drag.css'

/**
 * Drag options for a Draggable list of the Customize page: the items slide
 * apart while one moves (no drop line), a drag starts after 4px, the dragged
 * item floats under the pointer and its slot stays empty, and Esc drops it
 * back where it was. `onMove(names)` gets the new order of the item names.
 */
export function useSortDrag(onMove) {
  let isCancelled = false

  function cancelOnEscape(event) {
    if (event.key !== 'Escape') return
    isCancelled = true
    event.preventDefault()
    event.stopPropagation()
    // the fallback drag ends on the pointer's release
    for (const type of ['pointerup', 'mouseup'])
      document.dispatchEvent(new MouseEvent(type, { bubbles: true }))
  }

  function stop() {
    window.removeEventListener('keydown', cancelOnEscape, true)
  }
  onBeforeUnmount(stop)

  return {
    options: {
      animation: 150,
      forceFallback: true,
      fallbackTolerance: 4,
      fallbackOnBody: true,
      handle: '[data-drag-handle]',
      ghostClass: 'customize-drag-slot',
      fallbackClass: 'customize-drag-item',
      chosenClass: 'customize-drag-chosen',
    },
    onStart() {
      isCancelled = false
      window.addEventListener('keydown', cancelOnEscape, true)
    },
    onEnd: stop,
    onUpdate(items) {
      if (!isCancelled) onMove(items.map((item) => item.name))
    },
  }
}
