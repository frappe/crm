const createResource = vi.hoisted(() => vi.fn(() => ({ data: null })))

vi.mock('frappe-ui', () => ({ createResource }))
vi.mock('vue-router', () => ({ useRoute: () => ({}), useRouter: () => ({}) }))

import { useDetailsTab } from '@/components/SidePanel/useDetailsTab'

describe('useDetailsTab', () => {
  beforeEach(() => createResource.mockClear())

  it('caches no layout without a tab, so the Data tab loads its own', () => {
    const details = useDetailsTab('CRM Deal', '')
    expect(createResource).not.toHaveBeenCalled()
    expect(details.opens('rows')).toBe(false)
  })

  it('loads the layout the tab reads', () => {
    useDetailsTab('CRM Deal', 'data')
    expect(createResource).toHaveBeenCalledWith(
      expect.objectContaining({
        cache: ['DataFields', 'CRM Deal'],
        auto: true,
      }),
    )
  })
})
