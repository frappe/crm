import { getShownRows } from './formDraft'

/*
 * "Copy my form into the CRM": the page address it starts from, and what Flow
 * says about a copy (`crm.api.setup.read_form`) once it is read or has failed.
 */

const NAMES_SHOWN = 4

/* The contact page the Website step found, else the website, else the email's domain. */
export function getCopyPrefill(brand = {}, suggestedWebsite = '') {
  return toAddress(brand.contactUrl || brand.website || suggestedWebsite || '')
}

/* An address as people type it: no scheme, no trailing slash. */
export function toAddress(url) {
  return url
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/$/, '')
}

/* Flow's line after a copy: how many fields, which are Lead fields, which are new. */
export function getCopiedLine(copy, draft) {
  const rows = getShownRows(draft)
  const site = toAddress(copy.url)
  const count = copy.fields.length
  const sections = draft.sections.length
  const lines = [
    sections > 1
      ? __('I copied {0} fields from {1}, in {2} sections.', [
          count,
          site,
          sections,
        ])
      : count === 1
        ? __('I copied 1 field from {0}.', [site])
        : __('I copied {0} fields from {1}.', [count, site]),
  ]
  const leadRows = rows.filter((row) => !row.isNew)
  const newRows = rows.filter((row) => row.isNew)
  if (leadRows.length)
    lines.push(
      leadRows.length === 1
        ? __('{0} is a Lead field.', [listNames(leadRows)])
        : __('{0} are Lead fields.', [listNames(leadRows)]),
    )
  if (newRows.length)
    lines.push(
      newRows.length === 1
        ? __('{0} is a new field, made when you publish.', [listNames(newRows)])
        : __('{0} are new fields, made when you publish.', [
            listNames(newRows),
          ]),
    )
  if (copy.more_fields)
    lines.push(
      __('The page has {0} more; I left those out.', [copy.more_fields]),
    )
  lines.push(__('Check it in the editor.'))
  return lines.join(' ')
}

/* Flow's line when no form could be read from the page. */
export function getCopyFailLine(copy) {
  const site = toAddress(copy.url)
  if (copy.reason === 'unreachable')
    return __("I couldn't open {0}. Check the address, or make a fresh form.", [
      site,
    ])
  if (copy.reason === 'script_form')
    return __(
      "The form on {0} comes from {1}. It is drawn by a script, so I can't read its fields from the page. Make a fresh form instead, or try another page.",
      [site, copy.provider],
    )
  return __(
    "I couldn't find a form on that page. Forms from HubSpot, Typeform or Google Forms are drawn by a script, so I can't read them from the page. Try the page your form is on, or make a fresh form.",
  )
}

function listNames(rows) {
  const names = rows.map((row) => row.label.trim())
  const shown =
    names.length > NAMES_SHOWN ? names.slice(0, NAMES_SHOWN - 1) : names
  const rest = names.length - shown.length
  const parts = rest ? [...shown, __('{0} more', [rest])] : shown
  return new Intl.ListFormat(document.documentElement.lang || 'en', {
    type: 'conjunction',
  }).format(parts)
}
