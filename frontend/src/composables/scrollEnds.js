import { useResizeObserver } from '@vueuse/core'
import { reactive } from 'vue'

/**
 * Which ends of a row that scrolls sideways are out of view, as `{ start,
 * end }`, for its fades and its chevron; `measure` runs on scroll and on a
 * resize, `scrollOn` scrolls a page further, else back to the start.
 */
export function useScrollEnds(element) {
  const hidden = reactive({ start: false, end: false })

  function measure() {
    const row = element.value
    if (!row) return
    const { scrollLeft, clientWidth, scrollWidth } = row
    hidden.start = scrollLeft > 1
    hidden.end = scrollLeft + clientWidth < scrollWidth - 1
  }

  function scrollOn() {
    const row = element.value
    const left = hidden.end ? row.scrollLeft + row.clientWidth * 0.8 : 0
    row.scrollTo({ left, behavior: 'smooth' })
  }

  useResizeObserver(element, measure)
  return { hidden, measure, scrollOn }
}
