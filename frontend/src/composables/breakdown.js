import { createHashLayer } from '@/composables/hashLayer'
import { BREAKDOWN_HASH } from '@/utils/layerHash'

/** A list's Breakdown dialog: open while the URL hash is "#breakdown". */
export const {
  isOpen: breakdownOpen,
  open: openBreakdown,
  close: closeBreakdown,
} = createHashLayer(BREAKDOWN_HASH)
