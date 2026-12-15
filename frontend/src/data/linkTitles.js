import { createResource } from 'frappe-ui'
import { inject, provide } from 'vue'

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
