// The side panel's Connections section: one row per doctype that links to the
// record, and the newest records of a row in its peek.

import {
  getFilterQuery,
  LIST_FILTERS_LABEL_QUERY,
  LIST_FILTERS_QUERY,
} from '@/utils/genericListView'
import { NOT_CONNECTIONS } from '@/utils/recordPage'

export const PEEK_SIZE = 5
// rows the section shows before "Show N more"
export const ROW_LIMIT = 5

/**
 * One row per doctype with linked records (`groups`, groupConnections's),
 * its records newest first, then a muted row for each doctype in `links`
 * (crm.api.record.ui.get_linking_doctypes's) with none. A row's `link` is the
 * field a new record fills; null when the user cannot create one or the link
 * sits in a child table row. Doctypes that do not open in CRM, and `hidden`
 * ones (a linkedList tab already lists them), are left out.
 */
export function getConnectionRows(groups, links, getRoute, hidden = []) {
  const rows = groups.map((group) => ({
    doctype: group.doctype,
    records: sortNewestFirst(group.records),
    count: group.count,
    countCapped: group.countCapped,
    link: null,
  }))
  for (const link of links) {
    if (
      NOT_CONNECTIONS.includes(link.doctype) ||
      hidden.includes(link.doctype) ||
      !getRoute(link.doctype)
    ) {
      continue
    }
    let row = rows.find((r) => r.doctype === link.doctype)
    if (!row) {
      row = {
        doctype: link.doctype,
        records: [],
        count: 0,
        countCapped: false,
        link: null,
      }
      rows.push(row)
    }
    if (!row.link && !link.table_fieldname) row.link = link
  }
  return rows
}

/**
 * Whether the side panel shows Connections: while the linked records load
 * (`groups` is null), then only when some link here.
 */
export function isConnectionsSectionShown(groups) {
  return groups === null || groups.length > 0
}

/** How many records a group or row has, as "1,000+" when the count stopped at its limit. */
export function getCountLabel(group) {
  return `${group.count.toLocaleString()}${group.countCapped ? '+' : ''}`
}

/** `row` with the exact count from `exactCounts` (doctype to count), once fetched. */
export function withExactCount(row, exactCounts) {
  const count = exactCounts[row.doctype]
  return count == null ? row : { ...row, count, countCapped: false }
}

/** How many doctypes link here: the rows with records. */
export function getConnectedCount(rows) {
  return rows.filter((row) => row.records.length).length
}

/**
 * The rows the section shows: the first ROW_LIMIT, or all when `showAll`;
 * `hiddenCount` is how many the limit leaves out.
 */
export function getShownRows(rows, showAll = false) {
  const hiddenCount = Math.max(rows.length - ROW_LIMIT, 0)
  return {
    rows: showAll ? rows : rows.slice(0, ROW_LIMIT),
    hiddenCount,
  }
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
