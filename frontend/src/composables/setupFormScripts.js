import { setupCustomizations } from '@/utils'
import { watch } from 'vue'

/**
 * Run a record's old setupForm scripts once on each visit to its page, so
 * their `deleteDoc` and `updateField` act on the open page, not on the first
 * one. They wait for the record to load, or to reload from the cache, so they
 * see the saved values. `getHelpers` returns what the page gives the scripts.
 * Sets the record's `_actions` and `_statuses`.
 */
export function useSetupFormScripts(document, scripts, getHelpers) {
  let ran = false
  watch(
    () => !document.get?.loading && document.doc && scripts?.data,
    async (rows) => {
      if (!rows?.length || ran) return
      ran = true
      const { actions = [], statuses = [] } = await setupCustomizations(rows, {
        doc: document.doc,
        ...getHelpers(),
      })
      document._actions = actions
      document._statuses = statuses
    },
    { immediate: true },
  )
}
