import { computed, nextTick, reactive } from 'vue'
import { useActiveTabManager } from '@/composables/useActiveTabManager'

const route = reactive({ hash: '' })
const push = vi.fn()

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ push }),
}))

beforeEach(() => {
  route.hash = ''
  push.mockClear()
  localStorage.clear()
})

describe('useActiveTabManager with every tab hidden', () => {
  it('does not throw or navigate', async () => {
    localStorage.setItem('lastDealTab', 'comments')
    const { activeTab } = useActiveTabManager(
      computed(() => []),
      'lastDealTab',
    )
    activeTab.value = 'emails'
    route.hash = '#emails'
    await expect(nextTick()).resolves.not.toThrow()
    expect(push).not.toHaveBeenCalled()
  })
})

describe('useActiveTabManager with a note link', () => {
  const tabs = computed(() => [{ value: 'activity' }, { value: 'notes' }])

  it('opens the notes tab and keeps the note in the url', async () => {
    route.hash = '#notes/gbp2a9uafp'
    const { activeTab } = useActiveTabManager(tabs, 'lastDealTab')
    await nextTick()
    expect(activeTab.value).toBe('notes')
    expect(push).not.toHaveBeenCalled()
  })

  it('switches to the notes tab when the link opens on the same page', async () => {
    const { activeTab } = useActiveTabManager(tabs, 'lastDealTab')
    route.hash = '#notes/gbp2a9uafp'
    await nextTick()
    await nextTick()
    expect(activeTab.value).toBe('notes')
    expect(push).not.toHaveBeenCalled()
  })
})

describe('useActiveTabManager under a settings address', () => {
  const tabs = computed(() => [{ value: 'activity' }, { value: 'emails' }])

  it('keeps the open tab while Settings holds the hash', async () => {
    route.hash = '#emails'
    const { activeTab } = useActiveTabManager(tabs, 'lastDealTab')
    route.hash = '#settings/brand'
    await nextTick()
    expect(activeTab.value).toBe('emails')
    expect(push).not.toHaveBeenCalled()
  })

  it('opens on the last tab and leaves the address alone', async () => {
    localStorage.setItem('lastDealTab', 'emails')
    route.hash = '#settings/brand'
    const { activeTab } = useActiveTabManager(tabs, 'lastDealTab')
    activeTab.value = 'activity'
    await nextTick()
    expect(push).not.toHaveBeenCalled()
  })
})
