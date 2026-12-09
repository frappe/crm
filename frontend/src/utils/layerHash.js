import { parseRecordDialogHash } from '@/utils/recordDialog'
import { isSettingsHash } from '@/utils/settingsHash'

// Search lives in the URL hash of any route, over the page it opened on.
export const SEARCH_HASH = '#search'

export function isSearchHash(hash) {
  return hash === SEARCH_HASH
}

// A list's Breakdown dialog lives in the URL hash of the list.
export const BREAKDOWN_HASH = '#breakdown'

/** A hash that holds a layer over the page (Settings, Search or Breakdown), never a tab or a timeline row. */
export function isLayerHash(hash) {
  return isSettingsHash(hash) || isSearchHash(hash) || hash === BREAKDOWN_HASH
}

/**
 * A guard's redirect keeps a layer hash, or a record dialog's ("#tasks/<name>"),
 * so the layer opens on the page it lands on.
 */
export function withLayerHash(to, redirect) {
  if (!redirect || typeof redirect !== 'object' || redirect.hash)
    return redirect
  const keeps = isLayerHash(to.hash) || parseRecordDialogHash(to.hash)
  return keeps ? { ...redirect, hash: to.hash } : redirect
}
