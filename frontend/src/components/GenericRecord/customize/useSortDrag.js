import { onBeforeUnmount } from 'vue'
import './drag.css'

/**
 * Drag options for a Draggable list of the Arrange page: a drag starts after
 * 4px; the dragged item stays in the list, faded, and moves through it as the
 * pointer moves (nothing changes size), with its image under the pointer; a
 * scrolling parent scrolls near its edges; Esc drops it back where it was;
 * a release over a disabled control still drops it. A press on
 * `[data-no-drag]` (an item's options button) never starts a drag.
 * `onMove(names, ...args)` gets the new order of the item names, and the
 * arguments after the items `onUpdate` got, such as which of two lists.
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
    document.body.classList.remove('customize-dragging')
  }
  onBeforeUnmount(stop)

  return {
    options: {
      animation: 150,
      forceFallback: true,
      fallbackTolerance: 4,
      fallbackOnBody: true,
      scrollSensitivity: 48,
      scrollSpeed: 12,
      bubbleScroll: true,
      handle: '[data-drag-handle]',
      filter: '[data-no-drag]',
      preventOnFilter: false,
      ghostClass: 'customize-drag-slot',
      fallbackClass: 'customize-drag-item',
      chosenClass: 'customize-drag-chosen',
    },
    onStart() {
      isCancelled = false
      window.addEventListener('keydown', cancelOnEscape, true)
      // a disabled button under the pointer would swallow the release
      document.body.classList.add('customize-dragging')
    },
    onEnd: stop,
    onUpdate(items, ...args) {
      if (!isCancelled)
        onMove(
          items.map((item) => item.name),
          ...args,
        )
    },
  }
}
