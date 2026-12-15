// A link to a list page may bring filters of its own in the URL, apart from the
// user's: Home's Brief records, one Data Import's records, or the records
// linked to another record (a record's Connections "View all"). The page
// applies them and shows one chip whose × clears them.

import { BRIEF_LIST_QUERY, BRIEF_QUERY } from '@/utils/brief'
import { importListFilters, importQueryKeys } from '@/utils/dataImport'
import {
  LIST_FILTERS_LABEL_QUERY,
  LIST_FILTERS_QUERY,
  getListQueryFilters,
} from '@/utils/genericListView'

/** The URL keys that carry a page filter, never the user's own filters. */
export const PAGE_FILTER_QUERY_KEYS = [
  LIST_FILTERS_QUERY,
  LIST_FILTERS_LABEL_QUERY,
  BRIEF_QUERY,
  ...BRIEF_LIST_QUERY,
  ...importQueryKeys,
]

/** The filters a linked-records or import URL brings; the Brief's load apart. */
export function getPageQueryFilters(query = {}) {
  return { ...getListQueryFilters(query), ...importListFilters(query) }
}

/**
 * The chip's label for the page filter in the URL, or '' for none. A link's
 * filters take `labeler(filters)`'s text (a list script's pageFilterLabel),
 * else "Linked to …".
 */
export function getPageFilterLabel(
  query = {},
  briefLabel = '',
  labeler = null,
) {
  if (briefLabel) return briefLabel
  if (query[LIST_FILTERS_QUERY]) {
    const label = labeler?.(getListQueryFilters(query))
    if (label) return label
    const linkedTo = query[LIST_FILTERS_LABEL_QUERY]
    return linkedTo ? __('Linked to {0}', [linkedTo]) : __('Linked to a record')
  }
  return query.import ? __('From import') : ''
}

/** The URL without its page filter. */
export function withoutPageFilterQuery(query = {}) {
  return Object.fromEntries(
    Object.entries(query).filter(
      ([key]) => !PAGE_FILTER_QUERY_KEYS.includes(key),
    ),
  )
}
