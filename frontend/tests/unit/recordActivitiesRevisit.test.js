import { describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent } from 'vue'

// frappe-ui's cache: a second createResource with the same key gets the
// first resource back, first options and all
const resources = {}
vi.mock('frappe-ui', () => ({
  call: vi.fn(),
  createResource: (options) => {
    const key = JSON.stringify(options.cache)
    resources[key] ??= { data: null, reload: vi.fn(), options }
    return resources[key]
  },
  getCachedResource: vi.fn(),
  toast: { error: vi.fn() },
}))
vi.mock('@/data/document', () => ({ isDocumentDeleted: () => false }))
vi.mock('@framework/ui/components/ActivityTimeline/pagination', () => ({
  applyFirstPage: vi.fn(),
  createHistoryPagination: () => ({
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    isPagedRow: () => false,
  }),
  createPagedSources: () => ({ hasMoreEmails: { value: false } }),
  isPagedRow: () => false,
}))
vi.mock('@framework/ui/socket', () => ({ subscribeToDoc: () => () => {} }))

import { useRecordActivities } from '@/data/recordActivities'

function visit(name) {
  let activities
  const Page = defineComponent({
    setup() {
      activities = useRecordActivities('CRM Deal', name, null)
      return () => null
    },
  })
  const app = createApp(Page)
  app.mount(document.createElement('div'))
  app.unmount()
  return activities
}

describe('useRecordActivities on a second visit', () => {
  it("pages the lead's emails from the cached timeline's first page", () => {
    visit('CRM-DEAL-1')
    const again = visit('CRM-DEAL-1')
    const lead = { doctype: 'CRM Lead', name: 'CRM-LEAD-1' }

    again.timeline.options.onSuccess({
      activities: [],
      more_emails_from: [lead],
    })

    expect(again.paginate.hasNextPage).toBe(true)
  })
})
