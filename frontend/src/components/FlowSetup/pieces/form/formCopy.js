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
  // a screenshot's copy has no page
  const site = copy.url ? toAddress(copy.url) : __('your screenshot')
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
      copy.url
        ? __('The page has {0} more; I left those out.', [copy.more_fields])
        : __('The screenshot has {0} more; I left those out.', [
            copy.more_fields,
          ]),
    )
  lines.push(__('Check it in the editor.'))
  return lines.join(' ')
}

/*
 * Flow's line when no form could be read, from a page or a screenshot. A page's
 * failure offers a screenshot next; a screenshot's, a sharper one.
 */
export function getCopyFailLine(copy) {
  const site = toAddress(copy.url || '')
  const lines = {
    unreachable: () =>
      __(
        "I couldn't open {0}. Check the address, or drop a screenshot of the form.",
        [site],
      ),
    script_form: () =>
      __(
        "The form on {0} comes from {1}. It is drawn by a script, so I can't read its fields from the page. Drop a screenshot of the form and I'll read that.",
        [site, copy.provider],
      ),
    framed_form: () =>
      __(
        "The form on {0} sits in a frame from another page, so I can't read its fields from here. Drop a screenshot of the form and I'll read that.",
        [site],
      ),
    no_form: () =>
      __(
        "I couldn't find a form on {0}. Forms from HubSpot, Typeform, Google Forms or a Frappe Web Form are drawn by a script, so I can't read them from the page. Drop a screenshot of the form and I'll read that.",
        [site],
      ),
    not_a_form: () =>
      __(
        "I couldn't see a form in that screenshot. Try one with the whole form in view, or make a fresh form.",
      ),
    unreadable: () =>
      __(
        "I couldn't read that image. Try a PNG or JPG screenshot of the form, or make a fresh form.",
      ),
    no_model: () =>
      __(
        "Reading a screenshot needs the setup's AI model, and it isn't set up. Make a fresh form instead.",
      ),
    model_failed: () =>
      __(
        "I couldn't read the screenshot just now. Try again, or make a fresh form.",
      ),
  }
  return (lines[copy.reason] ?? lines.no_form)()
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
