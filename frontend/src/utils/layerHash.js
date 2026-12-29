import { isSettingsHash } from '@/utils/settingsHash'

// Search lives in the URL hash of any route, over the page it opened on.
export const SEARCH_HASH = '#search'

export function isSearchHash(hash) {
  return hash === SEARCH_HASH
}

/** A hash that holds a layer over the page (Settings or Search), never a tab or a timeline row. */
export function isLayerHash(hash) {
  return isSettingsHash(hash) || isSearchHash(hash)
}

/** A guard's redirect keeps a layer hash, so the layer opens on the page it lands on. */
export function withLayerHash(to, redirect) {
  if (!redirect || typeof redirect !== 'object' || redirect.hash)
    return redirect
  return isLayerHash(to.hash) ? { ...redirect, hash: to.hash } : redirect
}
