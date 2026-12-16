// A list script's autoReload: the list reloads while a shown row passes `when`
// and the tab is visible
import { useListAutoReload } from '@/composables/listAutoReload'
import { createApp, nextTick, ref } from 'vue'

const visibility = ref('visible')
vi.mock('@vueuse/core', () => ({ useDocumentVisibility: () => visibility }))

function mountReload(options) {
  const app = createApp({
    setup() {
      useListAutoReload(options)
      return () => null
    },
  })
  app.mount(document.createElement('div'))
  return app
}

describe('useListAutoReload', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    visibility.value = 'visible'
  })
  afterEach(() => vi.useRealTimers())

  function setup(rows, autoReload) {
    const reload = vi.fn()
    const loading = ref(false)
    const app = mountReload({
      autoReload: () => autoReload,
      rows,
      isLoading: () => loading.value,
      reload,
    })
    return { reload, loading, app }
  }

  const running = { seconds: 5, when: (row) => row.status === 'In Progress' }

  it('reloads every few seconds while a row runs, and stops when none does', async () => {
    const rows = ref([{ status: 'In Progress' }])
    const { reload, app } = setup(rows, running)
    vi.advanceTimersByTime(10000)
    expect(reload).toHaveBeenCalledTimes(2)
    rows.value = [{ status: 'Success' }]
    await nextTick()
    vi.advanceTimersByTime(10000)
    expect(reload).toHaveBeenCalledTimes(2)
    app.unmount()
  })

  it('waits while the tab is hidden or a load still runs', async () => {
    const rows = ref([{ status: 'In Progress' }])
    const { reload, loading, app } = setup(rows, running)
    visibility.value = 'hidden'
    await nextTick()
    vi.advanceTimersByTime(10000)
    expect(reload).not.toHaveBeenCalled()
    visibility.value = 'visible'
    loading.value = true
    await nextTick()
    vi.advanceTimersByTime(5000)
    expect(reload).not.toHaveBeenCalled()
    loading.value = false
    vi.advanceTimersByTime(5000)
    expect(reload).toHaveBeenCalledTimes(1)
    app.unmount()
  })

  it('waits at least 2 seconds, and does nothing with no autoReload', () => {
    const rows = ref([{ status: 'In Progress' }])
    const fast = setup(rows, { ...running, seconds: 0.1 })
    vi.advanceTimersByTime(1999)
    expect(fast.reload).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(fast.reload).toHaveBeenCalledTimes(1)
    fast.app.unmount()
    const none = setup(rows, null)
    vi.advanceTimersByTime(10000)
    expect(none.reload).not.toHaveBeenCalled()
    none.app.unmount()
  })

  it('waits at most an hour, so a huge seconds is not a tight loop', () => {
    const rows = ref([{ status: 'In Progress' }])
    const slow = setup(rows, { ...running, seconds: Infinity })
    vi.advanceTimersByTime(3599 * 1000)
    expect(slow.reload).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(slow.reload).toHaveBeenCalledTimes(1)
    slow.app.unmount()
  })
})
