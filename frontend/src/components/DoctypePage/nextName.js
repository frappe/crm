import { createResource } from 'frappe-ui'

// What a naming rule gives the next record, for the Settings tab's "The next
// record gets" row. Best effort and frontend only: a pattern's date parts are
// today's and its number follows the newest record's, so deleted records or
// another series can make Frappe's own counter differ.

// Frappe names a record by its autoname's prefix; the rule only fills it in
const SAID = {
  prompt: 'The ID the person types',
  hash: 'A random ten-letter ID',
  uuid: 'A random UUID',
}

/** Whether the next name needs the newest record's name. */
export function isCounted(autoname) {
  const text = (autoname || '').toLowerCase()
  return Boolean(text) && !SAID[text] && !text.startsWith('field:')
}

/**
 * The next record's name, or ''. `autoname` is the draft's, `series` the
 * naming_series field's first option, `latest` the newest record's name,
 * `getFieldLabel(fieldname)` names a field.
 */
export function getNextName({ autoname, series, latest, getFieldLabel }) {
  const text = autoname || ''
  const lower = text.toLowerCase()
  // no autoname: a script names it, or a pattern is still to be typed
  if (!text) return ''
  if (SAID[lower]) return __(SAID[lower])
  if (lower === 'autoincrement')
    return String((parseInt(String(latest)) || 0) + 1)
  if (lower.startsWith('field:')) {
    const fieldname = text.slice('field:'.length)
    return fieldname
      ? __("The record's {0}", [getFieldLabel(fieldname) || fieldname])
      : ''
  }
  const parts = getParts(text, series)
  return parts ? fillParts(parts, latest, getFieldLabel) : ''
}

// a pattern as its parts: "CRM-.YYYY.-" (dots) or "format:CRM-{YYYY}-{#####}"
function getParts(autoname, series) {
  if (autoname.startsWith('format:'))
    return autoname.slice('format:'.length).split(/\{([^}]*)\}/)
  const text = autoname.startsWith('naming_series:') ? series : autoname
  if (!text) return null
  // Frappe counts with five digits when a series has none
  return text.includes('#') ? text.split('.') : [...text.split('.'), '#####']
}

const today = () => {
  const now = new Date()
  const two = (number) => String(number).padStart(2, '0')
  return {
    YYYY: String(now.getFullYear()),
    YY: String(now.getFullYear()).slice(2),
    MM: two(now.getMonth() + 1),
    DD: two(now.getDate()),
  }
}

function fillParts(parts, latest, getFieldLabel) {
  const dates = today()
  let text = ''
  for (const part of parts) {
    if (/^#+$/.test(part)) return text + getCount(text, part.length, latest)
    const label = !dates[part] && getFieldLabel(part)
    text += dates[part] || (label ? `{${label}}` : part)
  }
  return text
}

// the number after `prefix` in the newest record's name, plus one
function getCount(prefix, digits, latest) {
  const rest =
    typeof latest === 'string' && latest.startsWith(prefix)
      ? latest.slice(prefix.length)
      : ''
  const last = /^\d+$/.test(rest) ? parseInt(rest) : 0
  return String(last + 1).padStart(digits, '0')
}

/** The newest record's name, asked once per doctype and cached. */
export function getLatestName(doctype) {
  return createResource({
    url: 'frappe.client.get_list',
    method: 'GET',
    cache: ['DoctypePage latest name', doctype],
    params: {
      doctype,
      fields: JSON.stringify(['name']),
      order_by: 'creation desc',
      limit_page_length: 1,
    },
    auto: true,
    transform: (rows) => rows?.[0]?.name || '',
  })
}
