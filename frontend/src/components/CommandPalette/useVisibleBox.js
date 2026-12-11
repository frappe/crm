import { computed, onBeforeUnmount, ref, watch } from 'vue'

/**
 * The visual viewport's top and height as a fixed layer's style, while
 * `isActive()`: a phone keyboard shrinks the visible screen, not the layout
 * one, so a layer of full layout height would hide its last rows under it.
 */
export function useVisibleBox(isActive) {
  const box = ref(null)
  const viewport = window.visualViewport

  function update() {
    box.value = { top: viewport.offsetTop, height: viewport.height }
  }

  function listen(active) {
    const method = active ? 'addEventListener' : 'removeEventListener'
    viewport[method]('resize', update)
    viewport[method]('scroll', update)
    if (active) update()
  }

  if (viewport) {
    watch(isActive, listen, { immediate: true })
    onBeforeUnmount(() => listen(false))
  }

  return computed(() =>
    box.value
      ? { top: `${box.value.top}px`, height: `${box.value.height}px` }
      : undefined,
  )
}
