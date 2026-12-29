// CRM Settings lives in the URL hash of any route: "#settings" or "#settings/<page key>".
const SETTINGS_HASH = /^#settings(?:\/(.*))?$/

/** The page key in a settings hash, '' for a bare "#settings", null for any other hash. */
export function parseSettingsHash(hash) {
  const match = (hash || '').match(SETTINGS_HASH)
  return match ? match[1] || '' : null
}

export function isSettingsHash(hash) {
  return parseSettingsHash(hash) !== null
}

export function getSettingsHash(page = '') {
  return page ? `#settings/${page}` : '#settings'
}
