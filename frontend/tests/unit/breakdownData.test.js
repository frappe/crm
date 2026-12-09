import { nextTick, ref } from 'vue'

// each get_breakdown request waits until the test answers it
const requests = []
vi.mock('frappe-ui', () => ({
  frappeRequest: vi.fn(
    (options) =>
      new Promise((resolve, reject) =>
        requests.push({ ...options, resolve, reject }),
      ),
  ),
  toast: { error: vi.fn() },
}))

const { toast } = await import('frappe-ui')
const {
  BREAKDOWN_URL,
  getAggregateRowKey,
  getBreakdownParams,
  toTableRow,
  useBreakdownData,
} = await import('@/composables/breakdownData')

const COUNT = { function: 'count' }
const SUM = { function: 'sum', fieldname: 'deal_value' }
const BY_STATUS = { fields: ['status'], aggregates: [COUNT, SUM] }

function page(rows, more = {}) {
  return {
    rows,
    has_more: false,
    total_count: rows.length,
    total_capped: false,
    totals: null,
    ...more,
  }
}

async function answer(index, value) {
  requests[index].resolve(value)
  await new Promise((resolve) => setTimeout(resolve))
}

beforeEach(() => {
  requests.length = 0
  toast.error.mockClear()
})

describe('get_breakdown arguments', () => {
  it('names each aggregate by its function and field', () => {
    expect(getAggregateRowKey(COUNT)).toBe('count')
    expect(getAggregateRowKey(SUM)).toBe('sum_deal_value')
  })

  it('sorts by the first aggregate, largest first, by default', () => {
    expect(getBreakdownParams(BY_STATUS)).toEqual({
      group_by: ['status'],
      aggregates: [COUNT, SUM],
      order_by: 'count desc',
      with_totals: false,
    })
  })

  it('sorts by the chosen column, under its row key', () => {
    const sort = (fieldname) =>
      getBreakdownParams({
        ...BY_STATUS,
        sort: [{ fieldname, direction: 'asc' }],
      }).order_by
    expect(sort('sum:deal_value')).toBe('sum_deal_value asc')
    expect(sort('status')).toBe('status asc')
    // a sort on a column no longer shown falls back to the default
    expect(sort('max:deal_value')).toBe('count desc')
  })

  it('asks for totals only when there is something to total', () => {
    expect(
      getBreakdownParams({ ...BY_STATUS, showTotals: true }).with_totals,
    ).toBe(true)
    expect(
      getBreakdownParams({
        fields: ['status'],
        aggregates: [],
        showTotals: true,
      }),
    ).toEqual({
      group_by: ['status'],
      aggregates: [],
      // the server orders by the group fields
      order_by: null,
      with_totals: false,
    })
  })

  it('puts each aggregate under the key the table reads', () => {
    const row = { status: 'Won', count: 2, sum_deal_value: 500 }
    expect(toTableRow(row, BY_STATUS.aggregates)).toEqual({
      ...row,
      _aggregate_0: 2,
      _aggregate_1: 500,
    })
  })
})

describe('useBreakdownData', () => {
  function setup(settings = { ...BY_STATUS, showTotals: true }) {
    const groupBy = ref(settings)
    const filters = ref({ status: ['!=', 'Lost'] })
    const data = useBreakdownData(() => 'CRM Deal', groupBy, filters)
    return { data, groupBy, filters }
  }

  it('loads the first page with totals in one request', async () => {
    const { data } = setup()
    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({
      url: BREAKDOWN_URL,
      method: 'QUERY',
      params: {
        doctype: 'CRM Deal',
        filters: { status: ['!=', 'Lost'] },
        group_by: ['status'],
        order_by: 'count desc',
        with_totals: true,
        start: 0,
        page_length: 20,
      },
    })
    expect(data.loading.value).toBe(true)

    await answer(
      0,
      page([{ status: 'Won', count: 2, sum_deal_value: 500 }], {
        has_more: true,
        total_count: 30,
        totals: { count: 9, sum_deal_value: 900 },
      }),
    )
    expect(data.loading.value).toBe(false)
    expect(data.rows.value[0]._aggregate_1).toBe(500)
    expect(data.totals.value).toMatchObject({ _aggregate_0: 9 })
    expect(data.rowCount.value).toBe(1)
    expect(data.totalCount.value).toBe(30)
    expect(data.hasCounts.value).toBe(true)
    expect(data.hasNextPage.value).toBe(true)
  })

  it('Load More adds the next page and keeps the totals', async () => {
    const { data } = setup()
    await answer(
      0,
      page([{ status: 'Won', count: 2 }], {
        has_more: true,
        totals: { count: 3 },
      }),
    )
    data.loadMore()
    expect(requests[1].params).toMatchObject({ start: 1, with_totals: false })
    await answer(1, page([{ status: 'Lost', count: 1 }]))
    expect(data.rows.value.map((row) => row.status)).toEqual(['Won', 'Lost'])
    expect(data.totals.value).toMatchObject({ count: 3 })
    expect(data.hasNextPage.value).toBe(false)
  })

  it('shows a capped group count as a floor', async () => {
    const { data } = setup()
    await answer(0, page([], { total_count: 1000, total_capped: true }))
    expect(data.totalCount.value).toBe(1000)
    expect(data.totalCapped.value).toBe(true)
  })

  it('refetches from the first page on a new grouping or filter, not on a resize or equal filters', async () => {
    const { groupBy, filters, data } = setup()
    await answer(0, page([{ status: 'Won', count: 2 }]))

    groupBy.value = { ...groupBy.value, widths: { status: '20rem' } }
    await nextTick()
    expect(requests).toHaveLength(1)

    filters.value = { status: ['!=', 'Lost'] }
    await nextTick()
    expect(requests).toHaveLength(1)

    filters.value = {}
    await nextTick()
    expect(requests).toHaveLength(2)
    groupBy.value = { ...groupBy.value, fields: ['deal_owner'] }
    await nextTick()
    expect(requests).toHaveLength(3)
    expect(requests[2].params).toMatchObject({ start: 0 })

    // the older answer lands last and is dropped
    await answer(2, page([{ deal_owner: 'ann', count: 1 }]))
    await answer(1, page([{ status: 'Lost', count: 5 }]))
    expect(data.rows.value).toEqual([
      { deal_owner: 'ann', count: 1, _aggregate_0: 1, _aggregate_1: undefined },
    ])
  })

  it('a new page length reloads from the first page', async () => {
    const { data } = setup()
    await answer(0, page([]))
    data.pageLength.value = 100
    await nextTick()
    expect(requests[1].params).toMatchObject({ start: 0, page_length: 100 })
  })

  it('fetches nothing while nothing is grouped', async () => {
    const { groupBy, data } = setup()
    groupBy.value = null
    await nextTick()
    await answer(0, page([{ status: 'Won', count: 2 }]))
    expect(requests).toHaveLength(1)
    expect(data.rows.value).toEqual([])
    expect(data.loading.value).toBe(false)
  })

  it('says when the breakdown fails', async () => {
    setup()
    requests[0].reject({ messages: ['Not permitted'] })
    await new Promise((resolve) => setTimeout(resolve))
    expect(toast.error).toHaveBeenCalledWith('Not permitted')
  })
})
