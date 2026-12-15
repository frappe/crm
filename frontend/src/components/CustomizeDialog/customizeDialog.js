import { createHashLayer } from '@/composables/hashLayer'
import router from '@/router'
import { useEventBus } from '@vueuse/core'
import { ref, shallowRef } from 'vue'
import {
  CUSTOMIZE_HASH,
  getCustomizeHash,
  parseCustomizeHash,
} from './customizeHash'

/**
 * The open Customize dialog, one for the app: `{ doctype, docname, doc,
 * initialPart, table, initialSelection, hasAddress }` (see CustomizeDialog's
 * props). CustomizeDialogHost draws it, so a record page, a create form, a
 * record dialog and a table's gear open the same dialog. `hasAddress` keeps
 * its part in the URL hash (customizeHash.js), as a record page's does.
 */
export const customizeRequest = shallowRef(null)
/** Each open draws a new dialog. */
export const customizeOpenCount = ref(0)

/** An addressed dialog is open while the hash names a part: a link or a reload opens it, Back closes it. */
const layer = createHashLayer(CUSTOMIZE_HASH, (hash) =>
  Boolean(parseCustomizeHash(hash)),
)
export const isCustomizeAddressed = layer.isOpen

export function openCustomizeDialog(request) {
  customizeOpenCount.value++
  customizeRequest.value = request
}

export function closeCustomizeDialog() {
  const request = customizeRequest.value
  customizeRequest.value = null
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

/**
 * `{ doctype, part }` after a part is saved: what draws that part's layout
 * loads it again. Call it in a component's setup, so its listener goes with it.
 */
export function useLayoutSaved() {
  return useEventBus('crm-customize-layout-saved')
}
