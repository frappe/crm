import { rowPartKey } from './parts'

// The Customize dialog over a record page lives in the page's URL hash:
// "#customize/details", "#customize/side-panel", "#customize/inbox-panel",
// "#customize/quick-entry", "#customize/required-fields" or
// "#customize/rows/<child doctype>".
export const CUSTOMIZE_HASH = '#customize'

const PART_SLUGS = {
  Details: 'details',
  'Side Panel': 'side-panel',
  'Inbox Panel': 'inbox-panel',
  'Quick Entry': 'quick-entry',
  'Required Fields': 'required-fields',
}
const ROW_SLUG = 'rows/'
const ROW_KEY = rowPartKey('')

/** The hash that shows a part (parts.js key) in the dialog. */
export function getCustomizeHash(partKey) {
  const slug = partKey.startsWith(ROW_KEY)
    ? ROW_SLUG + partKey.slice(ROW_KEY.length)
    : PART_SLUGS[partKey]
  return `${CUSTOMIZE_HASH}/${slug}`
}

/**
 * The part a "#customize/<part>" hash shows, as `{ part }` (a parts.js key),
 * or null for any other hash. The router encodes and decodes the hash, so a
 * child doctype is as it is.
 */
export function parseCustomizeHash(hash) {
  const prefix = `${CUSTOMIZE_HASH}/`
  if (!hash?.startsWith(prefix)) return null
  const slug = hash.slice(prefix.length)
  if (slug.startsWith(ROW_SLUG) && slug.length > ROW_SLUG.length)
    return { part: rowPartKey(slug.slice(ROW_SLUG.length)) }
  const part = Object.keys(PART_SLUGS).find((key) => PART_SLUGS[key] === slug)
  return part ? { part } : null
}

/** The record page's tab a part edits, as its hash: the Details tab's for Details, else none. */
export function getClosedHash(hash) {
  return parseCustomizeHash(hash)?.part === 'Details' ? '#details' : ''
}
