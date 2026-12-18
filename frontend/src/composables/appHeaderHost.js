import { onBeforeUnmount, onMounted, shallowRef } from 'vue'

/**
 * Where the desktop app header sits: null for its own place above the page,
 * or an element a page gives it, so a split page keeps the header over one
 * column and lets the other run the full height.
 */
export const appHeaderHost = shallowRef(null)

/** Hosts the app header in `target` (a template ref) while the page is mounted. */
export function useAppHeaderHost(target) {
  onMounted(() => (appHeaderHost.value = target.value))
  onBeforeUnmount(() => {
    if (appHeaderHost.value === target.value) appHeaderHost.value = null
  })
}
