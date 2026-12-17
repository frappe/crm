import { effectScope, nextTick, ref } from 'vue'

const { call, isPhone, longPress } = vi.hoisted(() => ({
  call: vi.fn(),
  isPhone: { value: true },
  longPress: { handler: null },
}))
vi.mock('frappe-ui', async (importOriginal) => ({
  ...(await importOriginal()),
  call,
  toast: { error: vi.fn(), success: vi.fn() },
}))
vi.mock('@/composables/phoneLayout', () => ({ isPhone }))
vi.mock('@/composables/phone', () => ({ isPhone, useBackClose: () => {} }))
vi.mock('@/composables/useLongPress', () => ({
  useLongPress: (_, handler) => (longPress.handler = handler),
}))
vi.mock('@/stores/session', () => ({ sessionStore: () => ({ user: 'me' }) }))

const { useInboxActions } = await import('@/composables/inboxActions')
const { usePhoneSelection } = await import('@/composables/inboxSelection')

// a long-press on the row named `name`
function press(name) {
  const target = { closest: () => ({ dataset: { item: name } }) }
  longPress.handler({ target })
}

describe('useInboxActions on several rows', () => {
  beforeEach(() => vi.clearAllMocks())

  it('marks every picked row done in one call and drops each', async () => {
    const removed = vi.fn()
    const { markDone } = useInboxActions(removed)
    await markDone([{ name: 'A' }, { name: 'B' }])
    expect(call).toHaveBeenCalledWith('crm.api.inbox.mark_done', {
      items: ['A', 'B'],
    })
    expect(removed.mock.calls).toEqual([['A'], ['B']])
  })

  it('still takes one row', async () => {
    const { snooze } = useInboxActions(vi.fn())
    await snooze({ name: 'A' }, { untilReply: true })
    expect(call).toHaveBeenCalledWith('crm.api.inbox.snooze', {
      items: ['A'],
      until: undefined,
      until_reply: true,
    })
  })
})

describe('usePhoneSelection', () => {
  let scope, rows, listKey, selection

  beforeEach(() => {
    rows = ref([{ name: 'A' }, { name: 'B' }, { name: 'C' }])
    listKey = ref('inbox')
    scope = effectScope()
    selection = scope.run(() => usePhoneSelection(ref(null), rows, listKey))
  })
  afterEach(() => scope.stop())

  it('starts Select with the pressed row picked', () => {
    press('B')
    expect(selection.selecting.value).toBe(true)
    expect(selection.selection.value).toEqual(['B'])
  })

  it('ticks and unticks rows on a press while selecting', () => {
    press('A')
    press('C')
    expect(selection.selection.value).toEqual(['A', 'C'])
    press('A')
    expect(selection.selection.value).toEqual(['C'])
  })

  it('ends when the last row is unticked', async () => {
    press('A')
    press('A')
    await nextTick()
    expect(selection.selecting.value).toBe(false)
  })

  it('drops rows that leave the list, and ends with none left', async () => {
    press('A')
    press('B')
    rows.value = [{ name: 'B' }, { name: 'C' }]
    await nextTick()
    expect(selection.selection.value).toEqual(['B'])
    rows.value = [{ name: 'C' }]
    await nextTick()
    await nextTick()
    expect(selection.selecting.value).toBe(false)
  })

  it('ends on another folder or filter', async () => {
    press('A')
    listKey.value = 'done'
    await nextTick()
    expect(selection.selecting.value).toBe(false)
    expect(selection.selection.value).toEqual([])
  })

  it('does nothing on a computer', () => {
    isPhone.value = false
    press('A')
    isPhone.value = true
    expect(selection.selecting.value).toBe(false)
  })
})
