import { useResizeObserver } from '@vueuse/core'
import { nextTick, ref, watch } from 'vue'

/**
 * How much of an action row fits: how many leading items wear their label
 * (`labelled`), and how many stay in the row at all (`visible`); the rest
 * belong in an overflow menu. Labels go first, then whole items, and one item
 * always stays named. As desk v2's record panel does it. `minimumVisible` is
 * how many items always stay in the row.
 *
 * The row must span its container, never shrink-wrap its content: otherwise
 * naming an item resizes the row, and the observer refits forever.
 */
export function useFittedActions(
  row,
  total,
  fitting,
  maxLabelled = total,
  minimumVisible = 1,
) {
  const labelled = ref(getLabelled())
  const visible = ref(total())
  let attempt = 0

  async function fit() {
    const element = row.value
    if (!element) return
    const token = ++attempt
    labelled.value = getLabelled()
    visible.value = total()
    await nextTick()
    if (!fitting()) return
    await shrink(element, labelled, 1, token)
    await shrink(element, visible, minimumVisible, token)
  }

  // each drop is measured against real layout; nextTick is a microtask, so
  // the browser never paints an oversized row
  async function shrink(element, count, minimum, token) {
    while (
      token === attempt &&
      count.value > minimum &&
      isOverflowing(element)
    ) {
      count.value--
      await nextTick()
    }
  }

  function getLabelled() {
    return fitting() ? Math.min(maxLabelled(), total()) : 0
  }

  useResizeObserver(row, fit)
  watch([row, total, fitting, maxLabelled], fit, { flush: 'post' })

  return { labelled, visible, fit }
}

function isOverflowing(element) {
  return element.scrollWidth > element.clientWidth
}
