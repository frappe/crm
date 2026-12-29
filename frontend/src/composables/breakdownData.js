// The Breakdown dialog's rows, from crm.api.list_view.get_breakdown: the same API an agent calls.
// It answers as frappe's useGroupByData does, so GroupByTable and ListFooter take it as they are.
import {
  aggregateKey,
  columnId,
  effectiveSort,
} from '@framework/ui/components/GroupBy'
import { frappeRequest, toast } from 'frappe-ui'
import { computed, ref, shallowRef, toValue, watch } from 'vue'

export const BREAKDOWN_URL = 'crm.api.list_view.get_breakdown'

/** An aggregate's key in get_breakdown's rows: "count", or "sum_deal_value". */
export function getAggregateRowKey(aggregate) {
  return aggregate.function === 'count'
    ? 'count'
    : `${aggregate.function}_${aggregate.fieldname}`
}

/** get_breakdown's arguments for a grouping, sorted as the table shows it. */
export function getBreakdownParams(settings) {
  const aggregates = settings.aggregates || []
  const [sort] = effectiveSort({ ...settings, aggregates })
  const sorted = aggregates.find((a) => columnId(a) === sort?.fieldname)
  const sortKey = sorted ? getAggregateRowKey(sorted) : sort?.fieldname
  return {
    group_by: settings.fields,
    aggregates: aggregates.map((a) =>
      a.function === 'count'
        ? { function: 'count' }
        : { function: a.function, fieldname: a.fieldname },
    ),
    order_by: sortKey ? `${sortKey} ${sort.direction}` : null,
    with_totals: Boolean(settings.showTotals && aggregates.length),
  }
}

/** A get_breakdown row (or totals) with each aggregate also under the key GroupByTable reads. */
export function toTableRow(row, aggregates = []) {
  const tableRow = { ...row }
  aggregates.forEach((aggregate, index) => {
    tableRow[aggregateKey(index)] = row[getAggregateRowKey(aggregate)]
  })
  return tableRow
}

export function useBreakdownData(doctype, groupBy, filters) {
  // groups per page, as the list footer starts
  const pageLength = ref(20)
  const response = shallowRef(null)
  const rows = shallowRef([])
  const loading = ref(false)
  // a newer request makes an older one's answer stale
  let latest = 0

  // the totals come with the first page; Load More adds groups only
  function request(settings, start) {
    const params = getBreakdownParams(settings)
    return frappeRequest({
      url: BREAKDOWN_URL,
      // group_by, aggregates and filters do not fit a query string: QUERY sends them as a body
      method: 'QUERY',
      params: {
        doctype: toValue(doctype),
        filters: toValue(filters),
        ...params,
        with_totals: params.with_totals && start === 0,
        start,
        page_length: pageLength.value,
      },
    })
  }

  async function load(start) {
    const settings = toValue(groupBy)
    if (!settings) return
    const id = ++latest
    loading.value = true
    try {
      const page = await request(settings, start)
      if (id !== latest) return
      const pageRows = page.rows.map((row) =>
        toTableRow(row, settings.aggregates),
      )
      rows.value = start ? [...rows.value, ...pageRows] : pageRows
      response.value = start
        ? { ...page, totals: response.value?.totals }
        : {
            ...page,
            totals: page.totals && toTableRow(page.totals, settings.aggregates),
          }
    } catch (error) {
      if (id !== latest) return
      toast.error(error.messages?.[0] || __('Could not load the breakdown'))
    } finally {
      if (id === latest) loading.value = false
    }
  }

  const reload = () => load(0)
  const loadMore = () => load(rows.value.length)

  // only what reaches the query refetches: a column resize, or the list handing over
  // equal filters in a new object, must not reset the loaded pages
  const query = computed(() => {
    const settings = toValue(groupBy)
    return settings ? JSON.stringify(getBreakdownParams(settings)) : null
  })
  const filtersKey = computed(() => JSON.stringify(toValue(filters) ?? {}))

  watch(
    [() => toValue(doctype), query, filtersKey, pageLength],
    () => {
      if (!toValue(groupBy)) {
        latest++
        loading.value = false
        rows.value = []
        response.value = null
        return
      }
      reload()
    },
    { immediate: true },
  )

  return {
    rows: computed(() => rows.value),
    totals: computed(() => response.value?.totals || null),
    loading: computed(() => loading.value),
    rowCount: computed(() => rows.value.length),
    totalCount: computed(() => response.value?.total_count ?? 0),
    totalCapped: computed(() => Boolean(response.value?.total_capped)),
    hasCounts: computed(() => Boolean(response.value)),
    hasNextPage: computed(() => Boolean(response.value?.has_more)),
    pageLength,
    loadMore,
    reload,
  }
}
