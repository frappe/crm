import {
  getFullPageRoute,
  getSplitRoute,
  hasRecordChanged,
} from '@/utils/splitView'
import { computed, watch } from 'vue'
import { useRoute } from 'vue-router'

/**
 * A lead or deal page drawn in a split view's pane. `onChanged(notify)` calls
 * `notify` when the record changes in a way its rail row may show.
 */
export function useSplitRecord(doctype, docname, { document }) {
  const route = useRoute()
  const fullPageRoute = computed(() =>
    getFullPageRoute(doctype, docname, route),
  )

  // where the pane goes when its record is deleted
  const listRoute = computed(() => getSplitRoute(doctype, null, route.query))

  function onChanged(notify) {
    watch(
      () => ({ modified: document.doc?.modified }),
      (after, before) => hasRecordChanged(before, after) && notify(),
    )
  }

  return { fullPageRoute, listRoute, onChanged }
}
