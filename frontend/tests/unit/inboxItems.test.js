import { effectScope, nextTick, reactive, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// each request waits until the test answers it, so the test sets the order
const requests = []
function answer(index, rows) {
  requests[index].resolve(rows)
  return flush()
}
const flush = () => new Promise((resolve) => setTimeout(resolve))
const makeRows = (from, count) =>
  Array.from({ length: count }, (_, i) => ({ name: `item-${from + i}` }))

const inbox = reactive({ lastUpdate: null })

const toast = { error: vi.fn() }
vi.mock('frappe-ui', () => ({
  call: vi.fn(),
  toast,
  frappeRequest: vi.fn(
    (request) =>
      new Promise((resolve, reject) =>
        requests.push({ ...request, resolve, reject }),
      ),
  ),
  createResource: (options) => {
    const resource = reactive({
      data: null,
      loading: false,
      fetched: false,
      setData: (data) => (resource.data = data),
      options,
    })
    return resource
  },
}))
vi.mock('@/stores/session', () => ({ sessionStore: () => ({ user: 'me' }) }))
vi.mock('@/stores/inbox', () => ({ inboxStore: () => inbox }))

const { useInboxItems } = await import('@/composables/inboxItems')

let scope
function setup(
  rows,
  filters = ref({ folder: 'Inbox', scope: 'me' }),
  options = {},
) {
  scope = effectScope()
  const list = scope.run(() => useInboxItems(filters, options))
  list.items.value.setData(rows)
  return list
}

beforeEach(() => {
  requests.length = 0
  inbox.lastUpdate = null
})
afterEach(() => scope.stop())

describe('useInboxItems paging during a refresh', () => {
  it('a page asked for during a refresh loads after it, from the fresh rows', async () => {
    const { items, loadMore } = setup(makeRows(0, 50))
    inbox.lastUpdate = { items: ['item-1'] }
    await nextTick()
    loadMore()
    await flush()
    expect(requests).toHaveLength(1)

    // the refresh asks for pages of 100, so a full one has more behind it
    await answer(0, makeRows(0, 100))
    expect(requests[1].params.start).toBe(100)
    await answer(1, makeRows(100, 50))
    expect(items.value.data).toHaveLength(150)
  })

  it('a refresh asked for during a page load reloads that page too', async () => {
    const { items, loadMore } = setup(makeRows(0, 50))
    loadMore()
    await flush()
    inbox.lastUpdate = { items: ['item-1'] }
    await nextTick()
    await answer(0, makeRows(50, 50))
    expect(items.value.data).toHaveLength(100)

    expect(requests[1].params).toMatchObject({ start: 0, page_length: 100 })
    await answer(1, makeRows(0, 100))
    expect(items.value.data).toHaveLength(100)
  })

  it('updates that come while a refresh waits share it', async () => {
    const { loadMore } = setup(makeRows(0, 50))
    loadMore()
    await flush()
    for (const name of ['item-1', 'item-2']) {
      inbox.lastUpdate = { items: [name] }
      await nextTick()
    }
    await answer(0, makeRows(50, 50))
    await answer(1, makeRows(0, 100))
    expect(requests).toHaveLength(2)
  })

  it('a filter change does not wait on the old list page', async () => {
    const filters = ref({ folder: 'Inbox', scope: 'me' })
    const { items, loadMore } = setup(makeRows(0, 50), filters)
    loadMore()
    await flush()
    filters.value = { folder: 'Done', scope: 'me' }
    await nextTick()
    items.value.setData(makeRows(0, 50))
    loadMore()
    await flush()
    expect(requests[1].params).toMatchObject({ folder: 'Done', start: 50 })

    await answer(0, makeRows(50, 50))
    expect(items.value.data).toHaveLength(50)
  })

  it('a pull during a waiting refresh shares it and says when it fails', async () => {
    const { refresh, loadMore } = setup(makeRows(0, 50))
    loadMore()
    await flush()
    const waiting = refresh()
    expect(refresh({ notify: true })).toBe(waiting)
    await answer(0, makeRows(50, 50))
    requests[1].reject(new Error('offline'))
    await waiting
    expect(requests).toHaveLength(2)
    expect(toast.error).toHaveBeenCalledOnce()
  })

  it('a reconnect reloads any list', async () => {
    setup(makeRows(0, 10), ref({ folder: 'Inbox', scope: 'me' }))
    inbox.lastUpdate = { items: [], reconnected: true }
    await flush()
    expect(requests).toHaveLength(1)
  })

  it.each(['unassigned', 'user', 'all'])(
    "changes of others' items reload a %s list once per 2 s",
    async (listScope) => {
      vi.useFakeTimers()
      setup(
        makeRows(0, 10),
        ref({ folder: 'Inbox', scope: listScope, user: 'b' }),
      )
      for (let i = 0; i < 3; i++) {
        inbox.lastUpdate = { items: [] }
        await nextTick()
        await vi.advanceTimersByTimeAsync(500)
      }
      expect(requests).toHaveLength(0)
      await vi.advanceTimersByTimeAsync(2000)
      expect(requests).toHaveLength(1)
      vi.useRealTimers()
    },
  )

  it("an Assigned to me list skips a change of others' items, and reloads for its own", async () => {
    vi.useFakeTimers()
    setup(makeRows(0, 10), ref({ folder: 'Inbox', scope: 'me' }))
    inbox.lastUpdate = { items: [] }
    await nextTick()
    await vi.advanceTimersByTimeAsync(3000)
    vi.useRealTimers()
    expect(requests).toHaveLength(0)
    inbox.lastUpdate = { items: ['item-1'] }
    await flush()
    expect(requests).toHaveLength(1)
  })

  it('an Unassigned list reloads when the user takes one of its items', async () => {
    setup(makeRows(0, 10), ref({ folder: 'Inbox', scope: 'unassigned' }))
    inbox.lastUpdate = { items: ['item-1'] }
    await flush()
    expect(requests).toHaveLength(1)
  })

  it('an Unread only list pages past the rows read here', async () => {
    const filters = ref({ folder: 'Inbox', scope: 'me', unread: true })
    const { items, loadMore } = setup(makeRows(0, 50), filters)
    items.value.data[0].is_read = 1
    items.value.data[1].is_read = 1
    loadMore()
    await flush()
    expect(requests[0].params).toMatchObject({ unread: true, start: 48 })
  })
})

describe('useInboxItems while not live', () => {
  it('an update reloads nothing until the list is live again', async () => {
    const isLive = ref(false)
    setup(makeRows(0, 1), undefined, { isLive: () => isLive.value })
    inbox.lastUpdate = { items: ['item-0'] }
    await flush()
    expect(requests).toHaveLength(0)
    isLive.value = true
    inbox.lastUpdate = { items: ['item-0'] }
    await flush()
    expect(requests).toHaveLength(1)
  })
})

describe('useInboxItems after a failed load', () => {
  it('a refresh that works clears the error', async () => {
    const { items, refresh } = setup(null)
    items.value.error = { message: 'Timeout' }
    refresh()
    await flush()
    await answer(0, [])
    expect(items.value.error).toBeNull()
    expect(items.value.data).toEqual([])
  })
})
