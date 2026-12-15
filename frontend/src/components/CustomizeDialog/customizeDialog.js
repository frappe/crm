import { useEventBus } from '@vueuse/core'
import { ref, shallowRef } from 'vue'

/**
 * The open Customize dialog, one for the app: `{ doctype, docname, doc,
 * initialPart, table, initialSelection, hasAddress, afterClose }` (see
 * CustomizeDialog's props). CustomizeDialogHost draws it, so a record page, a
 * create form, a record dialog and a table's gear open the same dialog.
 * `hasAddress` keeps its part in the URL hash (customizeAddress.js), as a
 * record page's does. `afterClose` runs once it closes, as a record dialog
 * opening again.
 */
export const customizeRequest = shallowRef(null)
/** Each open draws a new dialog. */
export const customizeOpenCount = ref(0)

export function openCustomizeDialog(request) {
  customizeOpenCount.value++
  customizeRequest.value = request
}

export function closeCustomizeDialog() {
  const request = customizeRequest.value
  customizeRequest.value = null
  request?.afterClose?.()
}

/**
 * `{ doctype, part }` after a part is saved: what draws that part's layout
 * loads it again. Call it in a component's setup, so its listener goes with it.
 */
export function useLayoutSaved() {
  return useEventBus('crm-customize-layout-saved')
}
