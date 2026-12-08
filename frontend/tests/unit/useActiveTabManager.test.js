import { computed, nextTick, reactive, ref } from 'vue'
import { useActiveTabManager } from '@/composables/useActiveTabManager'

const route = reactive({ hash: '' })
const replace = vi.fn((to) => (route.hash = to.hash))

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ replace }),
}))

beforeEach(() => {
  route.hash = ''
  replace.mockClear()
})

const tabs = computed(() => [
  { value: 'activity' },
  { value: 'emails' },
  { value: 'attachments' },
])

describe('useActiveTabManager', () => {
  it('opens the tab named in the hash', () => {
    route.hash = '#attachments'
    const { activeTab } = useActiveTabManager(tabs, ref('emails'))
    expect(activeTab.value).toBe('attachments')
  })

  it('opens the last tab when the hash names none', () => {
    const { activeTab } = useActiveTabManager(tabs, ref('emails'))
    expect(activeTab.value).toBe('emails')
  })

  it('opens the first tab when the last one is not shown', () => {
    const { activeTab } = useActiveTabManager(tabs, ref('comments'))
    expect(activeTab.value).toBe('activity')
  })

  it('opens the first tab for a hash that names a timeline row', () => {
    route.hash = '#a1b2c3'
    const { activeTab } = useActiveTabManager(tabs, ref('emails'))
    expect(activeTab.value).toBe('activity')
  })

  it("opens Details for the old Lead and Deal pages' #data", () => {
    route.hash = '#data'
    const withDetails = computed(() => [
      { value: 'activity' },
      { value: 'details' },
    ])
    const { activeTab } = useActiveTabManager(withDetails, ref(''))
    expect(activeTab.value).toBe('details')
  })

  it('keeps a shown tab named data', () => {
    route.hash = '#data'
    const withData = computed(() => [{ value: 'details' }, { value: 'data' }])
    const { activeTab } = useActiveTabManager(withData, ref(''))
    expect(activeTab.value).toBe('data')
  })

  it('replaces the hash and remembers the tab on a pick', () => {
    const lastTab = ref('')
    const { activeTab } = useActiveTabManager(tabs, lastTab)
    activeTab.value = 'attachments'
    expect(replace).toHaveBeenCalledWith(
      expect.objectContaining({ hash: '#attachments' }),
    )
    expect(lastTab.value).toBe('attachments')
    expect(activeTab.value).toBe('attachments')
  })

  it('shows a pick at once, before the router writes the hash', async () => {
    replace.mockImplementationOnce(() => Promise.resolve())
    const { activeTab, changeTabTo } = useActiveTabManager(tabs, ref(''))
    changeTabTo('emails')
    expect(activeTab.value).toBe('emails')
    route.hash = '#attachments'
    await nextTick()
    expect(activeTab.value).toBe('attachments')
  })

  it('leaves the address alone when the open tab is set again', () => {
    const { activeTab } = useActiveTabManager(tabs, ref(''))
    activeTab.value = 'activity'
    expect(replace).not.toHaveBeenCalled()
  })

  it('ignores a pick of a tab that is not shown', () => {
    const lastTab = ref('emails')
    const { changeTabTo } = useActiveTabManager(tabs, lastTab)
    changeTabTo('whatsapp')
    expect(replace).not.toHaveBeenCalled()
    expect(lastTab.value).toBe('emails')
  })

  it('remembers the tab a hash opened', () => {
    route.hash = '#attachments'
    const lastTab = ref('')
    useActiveTabManager(tabs, lastTab)
    expect(lastTab.value).toBe('attachments')
  })

  it('opens a tab from the hash once it is shown', async () => {
    const scriptTabs = ref([{ value: 'activity' }])
    route.hash = '#invoices'
    const lastTab = ref('')
    const { activeTab } = useActiveTabManager(
      computed(() => scriptTabs.value),
      lastTab,
    )
    expect(activeTab.value).toBe('activity')
    scriptTabs.value = [...scriptTabs.value, { value: 'invoices' }]
    await nextTick()
    expect(activeTab.value).toBe('invoices')
    expect(lastTab.value).toBe('invoices')
  })
})

describe('useActiveTabManager with every tab hidden', () => {
  it('does not throw or navigate', async () => {
    const { activeTab } = useActiveTabManager(
      computed(() => []),
      ref('comments'),
    )
    activeTab.value = 'emails'
    route.hash = '#emails'
    await expect(nextTick()).resolves.not.toThrow()
    expect(activeTab.value).toBeUndefined()
    expect(replace).not.toHaveBeenCalled()
  })
})

describe('useActiveTabManager with a note link', () => {
  const noteTabs = computed(() => [{ value: 'activity' }, { value: 'notes' }])

  it('opens the notes tab and keeps the note in the url', () => {
    route.hash = '#notes/gbp2a9uafp'
    const { activeTab } = useActiveTabManager(noteTabs, ref(''))
    expect(activeTab.value).toBe('notes')
    expect(replace).not.toHaveBeenCalled()
  })

  it('switches to the notes tab when the link opens on the same page', async () => {
    const { activeTab } = useActiveTabManager(noteTabs, ref(''))
    route.hash = '#notes/gbp2a9uafp'
    await nextTick()
    expect(activeTab.value).toBe('notes')
    expect(replace).not.toHaveBeenCalled()
  })
})

describe('useActiveTabManager under a settings address', () => {
  it('keeps the open tab while Settings holds the hash', async () => {
    route.hash = '#emails'
    const { activeTab } = useActiveTabManager(tabs, ref(''))
    route.hash = '#settings/brand'
    await nextTick()
    expect(activeTab.value).toBe('emails')
    expect(replace).not.toHaveBeenCalled()
  })

  it('opens on the last tab and leaves the address alone', () => {
    route.hash = '#settings/brand'
    const lastTab = ref('emails')
    const { activeTab } = useActiveTabManager(tabs, lastTab)
    expect(activeTab.value).toBe('emails')
    activeTab.value = 'activity'
    expect(activeTab.value).toBe('activity')
    expect(replace).not.toHaveBeenCalled()
  })
})
