import { call, createResource } from 'frappe-ui'
import { reactive } from 'vue'

/**
 * Titles of the records a record's Link fields point to, keyed "<doctype>::<name>".
 * One request per record: every side panel on the page shares the cached resource.
 */
export function useLinkTitles(doctype, name) {
  return createResource({
    url: 'crm.api.record.get_link_titles',
    method: 'GET',
    cache: ['link_titles', doctype, name],
    params: { doctype, name },
    initialData: {},
    auto: true,
  })
}

/** The title a Link or Dynamic Link value shows: its record's title, else the name. */
export function getLinkTitle(titles, field, doc) {
  const value = doc[field.fieldname]
  const target = field.fieldtype === 'Link' ? field.options : doc[field.options]
  return (value && titles?.[`${target}::${value}`]) || value
}

const requestedTitles = new Set()
const recordTitles = reactive({})

/**
 * Records whose titles the page already has, such as the users store's, so pickers
 * show them without a request. `titles` maps each name to its title.
 */
export function setRecordTitles(doctype, titles) {
  for (const [name, title] of Object.entries(titles)) {
    const key = `${doctype}::${name}`
    requestedTitles.add(key)
    if (title && title !== name) recordTitles[key] = title
  }
}

/**
 * The title of one record, as frappe's Link control shows it, or '' while it loads and
 * when the record has none or doesn't exist. Fetched once per page load.
 */
export function getRecordTitle(doctype, name) {
  const key = `${doctype}::${name}`
  if (!requestedTitles.has(key)) {
    requestedTitles.add(key)
    call('frappe.desk.search.get_link_title', { doctype, docname: name }).then(
      (title) => {
        if (title && title !== name) recordTitles[key] = title
      },
    )
  }
  return recordTitles[key] || ''
}

// operators whose value is a record; "like" holds a pattern, "is" holds set / not set
const RECORD_OPERATORS = [
  'equals',
  'not equals',
  'in',
  'not in',
  'descendants of (inclusive)',
]

/**
 * Fetches the titles of filter conditions' Link values ahead, so a filter control
 * shows them as it opens. Each condition is `{ field, operator, value }`.
 */
export function prefetchLinkTitles(conditions) {
  for (const { field, operator, value } of conditions) {
    if (field?.fieldtype !== 'Link' || !field.options) continue
    if (!RECORD_OPERATORS.includes(operator)) continue
    for (const v of [value].flat()) {
      if (typeof v === 'string' && v && v !== '@me')
        getRecordTitle(field.options, v)
    }
  }
}
