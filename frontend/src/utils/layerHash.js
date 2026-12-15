import { parseCustomizeHash } from '@/components/CustomizeDialog/customizeHash'
import { parseRecordDialogHash } from '@/utils/recordDialog'
import { isSettingsHash } from '@/utils/settingsHash'

// Search lives in the URL hash of any route, over the page it opened on.
export const SEARCH_HASH = '#search'

export function isSearchHash(hash) {
  return hash === SEARCH_HASH
}

// A list's Breakdown dialog lives in the URL hash of the list.
export const BREAKDOWN_HASH = '#breakdown'

// The import dialog over a list: "#data-import" for a new import, then
// "#data-import/<import>" once the import is saved.
export const DATA_IMPORT_HASH = '#data-import'

/**
 * The import a "#data-import" hash shows, as `{ name }` (null for a new one), or
 * null. The router encodes and decodes the hash, so the name is as it is.
 */
export function parseDataImportHash(hash) {
  if (hash === DATA_IMPORT_HASH) return { name: null }
  const prefix = `${DATA_IMPORT_HASH}/`
  if (!hash?.startsWith(prefix) || hash.length === prefix.length) return null
  return { name: hash.slice(prefix.length) }
}

/** The hash that shows an import in the dialog; a new one with no name. */
export function getDataImportHash(name = null) {
  return name ? `${DATA_IMPORT_HASH}/${name}` : DATA_IMPORT_HASH
}

// The field finder over a record page or the DocType page.
export const FIND_FIELD_HASH = '#find-field'

/** A hash that holds a layer over the page (Settings, Search, Breakdown, an import, the field finder or the Customize dialog), never a tab or a timeline row. */
export function isLayerHash(hash) {
  return (
    isSettingsHash(hash) ||
    isSearchHash(hash) ||
    hash === BREAKDOWN_HASH ||
    hash === FIND_FIELD_HASH ||
    Boolean(parseDataImportHash(hash)) ||
    Boolean(parseCustomizeHash(hash))
  )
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
