import { describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, reactive, ref } from 'vue'

const history = reactive({
  hasNextPage: false,
  isFetchingNextPage: false,
  fetchNextPage: vi.fn(),
  isPagedRow: () => false,
})
vi.mock('frappe-ui', () => ({
  call: vi.fn(),
  createResource: (options) => ({ data: null, reload: vi.fn(), options }),
  getCachedResource: vi.fn(),
  toast: { error: vi.fn() },
}))
vi.mock('@/data/document', () => ({ isDocumentDeleted: () => false }))
vi.mock('@framework/ui/components/ActivityTimeline/pagination', () => ({
  applyFirstPage: (sources, response) => {
    sources.hasMoreEmails.value = !!response.has_more_emails
    sources.hasMoreMilestones.value = !!response.has_more_milestones
  },
  createHistoryPagination: () => history,
  createPagedSources: () => ({
    hasMoreEmails: ref(false),
    hasMoreMilestones: ref(false),
    milestoneStart: ref(0),
  }),
  isPagedRow: () => false,
}))
vi.mock('@framework/ui/socket', () => ({ subscribeToDoc: () => () => {} }))

import { useRecordActivities } from '@/data/recordActivities'

let visits = 0
function visit(response) {
  let activities
  const Page = defineComponent({
    setup() {
      activities = useRecordActivities('CRM Deal', `CRM-DEAL-${++visits}`)
      return () => null
    },
  })
  createApp(Page).mount(document.createElement('div'))
  activities.timeline.options.onSuccess({ activities: [], ...response })
  return activities.olderEmails
}

describe("useRecordActivities' olderEmails", () => {
  it('has more while the record has older emails of its own', () => {
    expect(visit({ has_more_emails: true }).hasMore).toBe(true)
  })

  it('has more while a lending record has older emails', () => {
    const lead = { doctype: 'CRM Lead', name: 'CRM-LEAD-1' }
    expect(visit({ more_emails_from: [lead] }).hasMore).toBe(true)
  })

  it('has none when only older milestones are left', () => {
    expect(visit({ has_more_milestones: true }).hasMore).toBe(false)
  })

  it('fetches through the history paging and shows its loading', () => {
    const older = visit({ has_more_emails: true })
    older.fetch()
    expect(history.fetchNextPage).toHaveBeenCalled()
    history.isFetchingNextPage = true
    expect(older.isLoading).toBe(true)
  })
})
