import { useDocumentVisibility } from '@vueuse/core'
import { computed, watchEffect } from 'vue'

// the shortest wait a list script can ask for, so a list never floods the server,
// and the longest, under setInterval's limit
export const MIN_RELOAD_SECONDS = 2
export const MAX_RELOAD_SECONDS = 3600

/**
 * Reload a list every `autoReload.seconds` while a shown row passes
 * `autoReload.when(row)` and the browser tab is visible (a list script's
 * `autoReload`). A tick skips while a load still runs.
 */
export function useListAutoReload({ autoReload, rows, isLoading, reload }) {
  const visibility = useDocumentVisibility()
  const seconds = computed(() => {
    const options = autoReload()
    if (!options || visibility.value !== 'visible') return 0
    if (!rows.value.some((row) => options.when(row))) return 0
    return Math.min(
      Math.max(options.seconds, MIN_RELOAD_SECONDS),
      MAX_RELOAD_SECONDS,
    )
  })

  watchEffect((onCleanup) => {
    if (!seconds.value) return
    const timer = setInterval(() => {
      if (!isLoading()) reload()
    }, seconds.value * 1000)
    onCleanup(() => clearInterval(timer))
  })
}
