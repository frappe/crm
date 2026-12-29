import { globalStore } from '@/stores/global'
import { onBeforeUnmount, onMounted } from 'vue'

const EVENT = 'domain_enrichment_progress'

/**
 * Run `reload` when a Domain Enrichment of a `doctype` record finishes, so the
 * fields it filled (a deal's logo) show without a manual refresh.
 */
export function useEnrichmentReload(doctype, reload) {
  const { $socket } = globalStore()

  function onProgress(data) {
    if (data?.status === 'completed' && data.reference_doctype === doctype) {
      reload()
    }
  }

  onMounted(() => $socket?.on(EVENT, onProgress))
  onBeforeUnmount(() => $socket?.off(EVENT, onProgress))
}
