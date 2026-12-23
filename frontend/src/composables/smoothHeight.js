import { nextTick, provide, ref } from 'vue'

/** The SmoothHeights below a true ref under this key switch at once. */
export const HEIGHTS_AT_ONCE = Symbol('heightsAtOnce')

/**
 * For a component with SmoothHeights below it: `drawAtOnce()` has what changes
 * in this tick switch with no transition, so the heights are final, to measure
 * or to focus in, when it resolves.
 */
export function useHeightsAtOnce() {
  const isAtOnce = ref(false)
  provide(HEIGHTS_AT_ONCE, isAtOnce)
  return async function drawAtOnce() {
    isAtOnce.value = true
    await nextTick()
    isAtOnce.value = false
  }
}
