// where the hand's image sits from the pointer's tip: below and right of it,
// clear of a tab's name under the pointer
export const HAND_OFFSET = { x: 12, y: 16 }
// the room kept between the image and a landing line under it
const LINE_GAP = 6

/**
 * What the pointer holds during a drag: Sortable's fallback image of the item
 * (made at drag start, on the body), placed below and right of the pointer.
 * An item with `data-chip-label` (and `data-chip-icon`, `data-chip-note`) is
 * held as one line of icon, name and note; any other keeps its own look.
 * When the item's 2px landing line runs under the image, the image steps
 * down past it, so the line stays in view. `press(event)` takes Sortable's
 * choose event; `hold(item)` its start; `release()` ends the drag.
 */
export function createDragHand() {
  let pressAt = null
  let pointer = null
  let image = null
  let item = null
  let frame = null

  function onPointerMove(event) {
    const point = event.touches?.[0] ?? event
    pointer = { x: point.clientX, y: point.clientY }
  }

  function followLine() {
    frame = requestAnimationFrame(followLine)
    const top = pointer.y + HAND_OFFSET.y
    const left = pointer.x + HAND_OFFSET.x
    const line = getLineRect(item)
    const isUnder =
      line &&
      line.top < top + image.offsetHeight + LINE_GAP &&
      line.bottom > top - LINE_GAP &&
      line.right > left &&
      line.left < left + image.offsetWidth
    image.style.translate = isUnder ? `0 ${line.bottom + LINE_GAP - top}px` : ''
  }

  return {
    press(event) {
      const point = event.originalEvent?.touches?.[0] ?? event.originalEvent
      pressAt = point ? { x: point.clientX, y: point.clientY } : null
    },
    hold(heldItem) {
      image = document.body.querySelector(':scope > .customize-drag-item')
      if (!image || !pressAt) return
      item = heldItem
      const { chipLabel, chipIcon, chipNote } = item.dataset
      if (chipLabel) {
        image.className = 'customize-drag-item customize-drag-chip'
        image.replaceChildren(...getChipParts(chipLabel, chipIcon, chipNote))
        image.style.width = ''
        image.style.height = ''
      }
      image.style.left = `${pressAt.x + HAND_OFFSET.x}px`
      image.style.top = `${pressAt.y + HAND_OFFSET.y}px`
      pointer = pressAt
      document.addEventListener('pointermove', onPointerMove, true)
      document.addEventListener('touchmove', onPointerMove, true)
      frame = requestAnimationFrame(followLine)
    },
    release() {
      cancelAnimationFrame(frame)
      document.removeEventListener('pointermove', onPointerMove, true)
      document.removeEventListener('touchmove', onPointerMove, true)
      frame = image = item = pressAt = null
    },
  }
}

// the item as a level 2px line, while it shows as one
function getLineRect(item) {
  const rect = item.getBoundingClientRect()
  const isLine = rect.height <= 4 && rect.width > rect.height
  return isLine && getComputedStyle(item).visibility === 'visible' ? rect : null
}

function getChipParts(label, icon, note) {
  const part = (className, text = '') => {
    const span = document.createElement('span')
    span.className = className
    span.textContent = text
    return span
  }
  return [
    icon && part(`${icon} size-4 shrink-0 text-ink-gray-5`),
    part('whitespace-nowrap', label),
    note && part('whitespace-nowrap text-ink-gray-5', note),
  ].filter(Boolean)
}
