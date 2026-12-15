import {
  CUSTOMIZE_HASH,
  getCustomizeHash,
  parseCustomizeHash,
} from '@/components/CustomizeDialog/customizeHash'

// The DocType page keeps its tab, and the part or section it shows, in the
// URL hash, as a record page keeps its tab: "#layout/details",
// "#layout/side-panel", "#layout/rows/<child doctype>" (the Customize
// dialog's part slugs), "#doctype-settings/<section>" ("#settings" is CRM's
// Settings dialog, utils/settingsHash.js). No hash is the Layout tab.

const LAYOUT = '#layout'
const SETTINGS = '#doctype-settings'

/** `{ tab: 'layout', part }` (a parts.js key, or null for the first part) or `{ tab: 'settings', section }` (null for the first). */
export function parseDoctypePageHash(hash) {
  if (hash === SETTINGS || hash?.startsWith(`${SETTINGS}/`))
    return { tab: 'settings', section: hash.slice(SETTINGS.length + 1) || null }
  const parsed = hash?.startsWith(`${LAYOUT}/`)
    ? parseCustomizeHash(CUSTOMIZE_HASH + hash.slice(LAYOUT.length))
    : null
  return { tab: 'layout', part: parsed?.part || null }
}

/** The hash of the Layout tab on a part (a parts.js key). */
export function getLayoutHash(partKey) {
  return LAYOUT + getCustomizeHash(partKey).slice(CUSTOMIZE_HASH.length)
}

/** The hash of the Settings tab on a section. */
export function getSettingsHash(section) {
  return `${SETTINGS}/${section}`
}
