import { createResource } from 'frappe-ui'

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
