import { effectScope, nextTick, reactive, ref, shallowRef } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const lists = {}
const refreshes = []
vi.mock('@/composables/inboxItems', () => ({
  isSettled: (resource) => Boolean(resource?.data || resource?.error),
  useInboxItems: (filters, { isLive }) => {
    const resource = reactive({
      data: null,
      error: null,
      setData: (data) => (resource.data = data),
    })
    const items = shallowRef(resource)
    const list = {
      items,
      isLive,
      rows: {
        get value() {
          return items.value.data || []
        },
      },
      hasMore: ref(false),
      refresh: () => refreshes.push(filters.value.scope),
    }
    lists[filters.value.scope] = list
    return list
  },
}))
const channels = ref([])
vi.mock('@/composables/inboxChannels', () => ({
  useInboxChannels: (isNeeded) => ({
    channels: {
      get value() {
        return isNeeded() ? channels.value : []
      },
    },
    isReady: ref(true),
    isNoneConnected: ref(false),
  }),
}))

const { useInboxUpNext } = await import('@/composables/inboxUpNext')
const { sortBySnoozeEnd } = await import('@/utils/inbox')

const rows = (...names) => names.map((name) => ({ name }))
let scope
let upNext
function setup({ folder = 'Inbox', scope: owner = 'me', shown = true } = {}) {
  const isShown = ref(shown)
  const filters = ref({ folder, scope: owner })
  scope = effectScope()
  upNext = scope.run(() => useInboxUpNext(filters, isShown))
  return { isShown, filters }
}
const keys = () => upNext.sections.value.map((section) => section.key)

beforeEach(() => {
  for (const key of Object.keys(lists)) delete lists[key]
  refreshes.length = 0
  channels.value = [{ key: 'whatsapp' }]
})
afterEach(() => scope.stop())

describe('useInboxUpNext', () => {
  it('is ready once both lists have loaded, so they draw together', () => {
    setup()
    lists.unassigned.items.value.data = rows('a')
    expect(upNext.isReady.value).toBe(false)
    lists.me.items.value.data = rows('b')
    expect(upNext.isReady.value).toBe(true)
    expect(keys()).toEqual(['unassigned', 'snoozed'])
  })

  it('leaves out a list the Inbox already shows beside it', async () => {
    const { filters } = setup({ scope: 'unassigned' })
    expect(lists.unassigned).toBeUndefined()
    lists.me.items.value.data = []
    // all the pane has: it says so instead of drawing nothing
    expect(keys()).toEqual(['snoozed'])

    filters.value = { folder: 'Snoozed', scope: 'me' }
    await nextTick()
    lists.unassigned.items.value.data = []
    expect(keys()).toEqual(['unassigned'])
  })

  it('loads nothing until shown, then refreshes each time it comes back', async () => {
    const { isShown } = setup({ shown: false })
    expect(lists).toEqual({})
    isShown.value = true
    await nextTick()
    expect(refreshes).toEqual([])
    isShown.value = false
    await nextTick()
    expect(lists.me.isLive()).toBe(false)
    isShown.value = true
    await nextTick()
    expect(refreshes.sort()).toEqual(['me', 'unassigned'])
  })

  it('offers the channels only when it has no conversation', () => {
    setup()
    lists.unassigned.items.value.data = []
    lists.me.items.value.data = []
    expect(upNext.channels.value).toHaveLength(1)
    lists.me.items.value.data = rows('a')
    expect(upNext.channels.value).toEqual([])
  })

  it('says what each list is for when there is no channel to offer either', () => {
    channels.value = []
    setup()
    lists.unassigned.items.value.data = []
    lists.me.items.value.data = []
    expect(upNext.sections.value.map((section) => section.empty)).toEqual([
      'Conversations without an owner show up here for anyone to take.',
      'Conversations you snooze wait here until they return.',
    ])
    lists.unassigned.items.value.data = rows('a')
    expect(keys()).toEqual(['unassigned'])
  })

  it('does not take a failed load for an empty list', () => {
    setup()
    lists.unassigned.items.value.error = { message: 'Timeout' }
    lists.me.items.value.data = []
    expect(upNext.isReady.value).toBe(true)
    expect(upNext.channels.value).toEqual([])
    expect(upNext.sections.value[0].empty).toMatch('Could not load')
  })

  it('shows five rows and links to the rest', () => {
    setup()
    lists.unassigned.items.value.data = rows('a', 'b', 'c', 'd', 'e', 'f')
    lists.unassigned.hasMore.value = true
    const [section] = upNext.sections.value
    expect(section.rows).toHaveLength(5)
    expect(section).toMatchObject({ count: '6+', hasMore: true })
  })

  it('drops a row from its list and reloads it, for one snoozed again', () => {
    setup()
    lists.unassigned.items.value.data = rows('a', 'b')
    lists.me.items.value.data = rows('c')
    upNext.removeRows(['a'])
    expect(upNext.findRow('a')).toBeNull()
    expect(upNext.findRow('c')).toEqual({ name: 'c' })
    expect(refreshes).toEqual(['unassigned'])
  })
})

describe('sortBySnoozeEnd', () => {
  it('puts the next to come back first and those waiting for a reply last', () => {
    const list = [
      { name: 'reply', until_reply: 1, snoozed_until: null },
      { name: 'late', snoozed_until: '2026-12-30 09:00:00' },
      { name: 'soon', snoozed_until: '2026-12-24 09:00:00' },
    ]
    expect(sortBySnoozeEnd(list).map((row) => row.name)).toEqual([
      'soon',
      'late',
      'reply',
    ])
  })
})
