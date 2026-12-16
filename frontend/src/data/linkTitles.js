import { call, createResource } from 'frappe-ui'
import { inject, provide, reactive } from 'vue'
// a namespace import: an older frappe without these exports only warns at build
import * as linkKit from '@framework/ui/components/Link'

const LINK_TITLES = Symbol('linkTitles')

/**
 * Titles of the records a record's Link fields point to, keyed "<doctype>::<name>".
 * Under a page that shares them (shareLinkTitles), its side panel and Details
 * form use one request; elsewhere the cached resource refreshes once per use.
 */
export function useLinkTitles(doctype, name) {
  const shared = inject(LINK_TITLES, null)
  if (shared?.doctype !== doctype || shared.name !== String(name)) {
    return createLinkTitles(doctype, name)
  }
  shared.resource ??= createLinkTitles(doctype, name)
  return shared.resource
}

/** One link titles request for the record page under this; made by its first user. */
export function shareLinkTitles(doctype, name) {
  provide(LINK_TITLES, { doctype, name: String(name), resource: null })
}

function createLinkTitles(doctype, name) {
  return createResource({
    url: 'crm.api.record.ui.get_link_titles',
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

// frappe#49522: the kit's Link title cache, shared with its own Link fields, so a title is
// read once per page and kit Links see the users CRM seeds. Older frappe keeps CRM's cache.
// TODO: drop CRM's cache once the frappe pin includes frappe#49522.
function hasKitTitles() {
  return Boolean(linkKit.getLinkTitle && linkKit.setLinkTitles)
}

const requestedTitles = new Set()
const recordTitles = reactive({})

/**
 * Records whose titles the page already has, such as the users store's, so pickers
 * show them without a request. `titles` maps each name to its title.
 */
export function setRecordTitles(doctype, titles) {
  if (hasKitTitles()) return linkKit.setLinkTitles(doctype, titles)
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
  // a filter's stand-in for the session user, not a record
  if (name === '@me') return ''
  if (hasKitTitles()) return linkKit.getLinkTitle(doctype, name) || ''
  const key = `${doctype}::${name}`
  if (!requestedTitles.has(key)) {
    requestedTitles.add(key)
    call('frappe.desk.search.get_link_title', { doctype, docname: name })
      .then((title) => {
        if (title && title !== name) recordTitles[key] = title
      })
      // no title then: the picker shows the name, as it did before
      .catch(() => {})
  }
  return recordTitles[key] || ''
}

/**
 * Fetches the titles of filter conditions' Link values ahead, so a filter control
 * shows them as it opens. Each condition is `{ field, operator, value }`.
 */
export function prefetchLinkTitles(conditions) {
  for (const { field, operator, value } of conditions) {
    if (field?.fieldtype !== 'Link' || !field.options) continue
    // only these show a CRM picker; `in` lists go to frappe's MultiLinkInput
    if (!['equals', 'not equals'].includes(operator)) continue
    if (typeof value === 'string' && value) getRecordTitle(field.options, value)
  }
}

/** Forgets every title, as on a fresh page load. For tests. */
export function resetRecordTitles() {
  requestedTitles.clear()
  for (const key of Object.keys(recordTitles)) delete recordTitles[key]
}
