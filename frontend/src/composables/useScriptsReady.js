import { onBeforeUnmount, ref, watchEffect } from 'vue'

// a script that never finishes gets the old late change, not a page that never opens
export const SCRIPTS_WAIT_MS = 3000

/**
 * True once a record page may draw what its scripts change (tabs, fields,
 * quick actions): the record's scripts ran (`document.scriptsLoaded`),
 * `hasNothingToWaitFor` (a ref that is true when nothing needs the wait) is
 * true, or SCRIPTS_WAIT_MS passed. Once true it stays true.
 */
export function useScriptsReady(document, hasNothingToWaitFor) {
  const areScriptsReady = ref(false)
  const hasWaited = ref(false)
  const timer = setTimeout(() => (hasWaited.value = true), SCRIPTS_WAIT_MS)
  onBeforeUnmount(() => clearTimeout(timer))
  watchEffect(() => {
    const isReady =
      Boolean(document.scriptsLoaded) ||
      hasNothingToWaitFor.value ||
      hasWaited.value
    if (isReady) areScriptsReady.value = true
  })
  return areScriptsReady
}
