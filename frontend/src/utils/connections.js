// The side panel's Connections section: one row per doctype with records
// linked to the record, the newest of them in its peek, and a + that creates
// a record of any doctype that can link here.

import {
  getFilterQuery,
  LIST_FILTERS_LABEL_QUERY,
  LIST_FILTERS_QUERY,
} from '@/utils/genericListView'
import { NOT_CONNECTIONS } from '@/utils/recordPage'

export const PEEK_SIZE = 5

/**
 * One row per doctype with linked records (`groups`, groupConnections's), its
 * records newest first. A row's `link` (crm.api.record.get_linking_doctypes's,
 * from `links`) is the field its View all filters by; null when the link
 * sits in a child table row or the user cannot create one.
 */
export function getConnectionRows(groups, links) {
  return groups.map((group) => ({
    doctype: group.doctype,
    records: sortNewestFirst(group.records),
    link: links.find((link) => isCreateLink(link, group.doctype)) || null,
  }))
}

/**
 * The doctypes the section's + creates, each with the `link` a new record
 * fills: the doctypes in `links` that open in CRM and link here outside a
 * child table, but for bookkeeping doctypes and `hidden` ones.
 */
export function getCreateOptions(links, getRoute, hidden = []) {
  const options = []
  for (const link of links) {
    const { doctype } = link
    if (NOT_CONNECTIONS.includes(doctype) || hidden.includes(doctype)) continue
    if (options.some((option) => option.doctype === doctype)) continue
    if (isCreateLink(link, doctype) && getRoute(doctype)) {
      options.push({ doctype, link })
    }
  }
  return options
}

function isCreateLink(link, doctype) {
  return link.doctype === doctype && !link.table_fieldname
}

/**
 * A peek's records: the newest PEEK_SIZE, each with the `label` it shows. A
 * record titled like this record (a Deal is titled by its organization) shows
 * its name instead.
 */
export function getPeekRecords(records, recordTitle) {
  return records.slice(0, PEEK_SIZE).map((record) => {
    const isOwnTitle = !record.title || record.title === recordTitle
    return {
      ...record,
      label: isOwnTitle ? record.reference_docname : record.title,
    }
  })
}

/** A new `link.doctype` record's defaults that link it to this record. */
export function getNewRecordValues(link, doctype, name) {
  const values = { [link.fieldname]: name }
  if (link.doctype_fieldname) values[link.doctype_fieldname] = doctype
  return values
}

/**
 * The URL query of a row's list filtered to `record` (doctype, name, title):
 * by its link field, else by the names of its linked records. A built-in list
 * page reads them from one `filters` key, and names the record from
 * `linked_to`; the generic list reads one key per field.
 */
export function getViewAllQuery(row, record, isBuiltInList = false) {
  const { doctype, name, title } = record
  const filters = row.link
    ? getNewRecordValues(row.link, doctype, name)
    : { name: ['in', row.records.map((linked) => linked.reference_docname)] }
  if (!isBuiltInList) return getFilterQuery(filters)
  return {
    [LIST_FILTERS_QUERY]: JSON.stringify(filters),
    [LIST_FILTERS_LABEL_QUERY]: title || name,
  }
}

function sortNewestFirst(records) {
  return [...records].sort((a, b) =>
    (b.modified || '').localeCompare(a.modified || ''),
  )
}
