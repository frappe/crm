import { createHashLayer } from '@/composables/hashLayer'
import router from '@/router'
import { closeCustomizeDialog, customizeRequest } from './customizeDialog'
import {
  CUSTOMIZE_HASH,
  getClosedHash,
  getCustomizeHash,
  parseCustomizeHash,
} from './customizeHash'

// The address of a dialog opened with `hasAddress` (a record page's): its part
// in the URL hash. Only CustomizeDialogHost reads this, so the openers stay
// free of the router.

/**
 * An addressed dialog is open while the hash names a part: a link or a reload
 * opens it, Back closes it. Closing one that came with the page leaves the
 * record page on the tab it edits: Details for the Details part.
 */
const layer = createHashLayer(
  CUSTOMIZE_HASH,
  (hash) => Boolean(parseCustomizeHash(hash)),
  { closedHash: getClosedHash },
)
export const isCustomizeAddressed = layer.isOpen

/** Closes the dialog, and an addressed one's hash with it. */
export function closeAddressedDialog() {
  const request = customizeRequest.value
  closeCustomizeDialog()
  if (request?.hasAddress && !layer.isClosing()) layer.close()
}

/**
 * The dialog shows a part (a parts.js key): an addressed dialog's hash names
 * it. The first part pushes the hash, so Back closes the dialog; a switch
 * replaces it.
 */
export function showCustomizePart(partKey) {
  if (!customizeRequest.value?.hasAddress) return
  const hash = getCustomizeHash(partKey)
  if (!layer.isOpen.value) return layer.open(hash)
  const { path, query, hash: current } = router.currentRoute.value
  if (current !== hash) return router.replace({ path, query, hash })
}
