import { onBeforeUnmount } from 'vue'
import './drag.css'

const RELEASE_EVENTS = ['pointerup', 'mouseup', 'touchend']

/**
 * Drag options for a Draggable list of the Arrange page: a drag starts after
 * 4px; the item's image, lifted with a shadow, follows the pointer; a faded
 * copy keeps its place; and the item itself is a 2px line that moves through
 * the list to where it will land; a scrolling parent scrolls near its edges;
 * Esc drops it back where it was; a release over a disabled control still
 * drops it. A press on `[data-no-drag]` (an item's options button, a name
 * being edited) never starts a drag. Bind `onUnchoose` too: it takes the
 * faded copy away before the list changes. `onMove(names, ...args)` gets the
 * new order of the item names, and the arguments after the items `onUpdate`
 * got, such as which of two lists.
 */
export function useSortDrag(onMove) {
  let isCancelled = false
  let origin = null

  let landing = null

  // the faded copy where the item was, not a place to drop on; the item
  // itself turns into the line only now, after Sortable measured its image
  function leaveOrigin(item) {
    origin = item.cloneNode(true)
    origin.classList.remove('customize-drag-ghost', 'customize-drag-chosen')
    origin.classList.add('customize-drag-origin')
    origin.removeAttribute('data-drag-handle')
    origin.setAttribute('aria-hidden', 'true')
    item.before(origin)
    item.classList.add('customize-drag-slot')
    landing = item
  }

  function removeOrigin() {
    origin?.remove()
    landing?.classList.remove('customize-drag-slot')
    origin = null
    landing = null
  }

  function cancelOnEscape(event) {
    if (event.key !== 'Escape') return
    isCancelled = true
    event.preventDefault()
    event.stopPropagation()
    // the fallback drag ends on the pointer's release
    for (const type of ['pointerup', 'mouseup'])
      document.dispatchEvent(new MouseEvent(type, { bubbles: true }))
  }

  // Sortable counts every sibling for the drop index, so the faded copy
  // must be gone before its drop handler on the document runs: else a drop
  // in place reads as a move one row down
  function removeOriginOnRelease() {
    for (const type of RELEASE_EVENTS)
      window.addEventListener(type, removeOrigin, { capture: true, once: true })
  }

  function stop() {
    removeOrigin()
    for (const type of RELEASE_EVENTS)
      window.removeEventListener(type, removeOrigin, { capture: true })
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
      // vuedraggable marks each item `[data-draggable]` and puts that before
      // this at the start, but not when it passes it again on a re-render;
      // the faded copy has the mark too
      draggable: '[data-draggable]:not(.customize-drag-origin)',
      filter: '[data-no-drag]',
      preventOnFilter: false,
      ghostClass: 'customize-drag-ghost',
      fallbackClass: 'customize-drag-item',
      chosenClass: 'customize-drag-chosen',
    },
    onStart(event) {
      isCancelled = false
      if (event?.item) leaveOrigin(event.item)
      removeOriginOnRelease()
      window.addEventListener('keydown', cancelOnEscape, true)
      // a disabled button under the pointer would swallow the release
      document.body.classList.add('customize-dragging')
    },
    onUnchoose: removeOrigin,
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
