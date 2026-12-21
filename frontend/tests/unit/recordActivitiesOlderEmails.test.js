import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, reactive, ref } from 'vue'

const history = reactive({
  hasNextPage: false,
  isFetchingNextPage: false,
  fetchNextPage: vi.fn(),
  isPagedRow: () => false,
})
vi.mock('frappe-ui', () => ({
  // a lent page that never lands keeps its paging loading
  call: vi.fn(() => new Promise(() => {})),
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

import { hasOlderOwnEmails, useRecordActivities } from '@/data/recordActivities'

const email = (key, extra = {}) => ({ type: 'email', key, ...extra })
const lead = { doctype: 'CRM Lead', name: 'CRM-LEAD-1' }

let visits = 0
let apps = []
function visit(response) {
  let activities
  const Page = defineComponent({
    setup() {
      activities = useRecordActivities('CRM Deal', `CRM-DEAL-${++visits}`)
      return () => null
    },
  })
  const app = createApp(Page)
  app.mount(document.createElement('div'))
  apps.push(app)
  activities.timeline.options.onSuccess({ activities: [], ...response })
  return activities
}

beforeEach(() => {
  history.isFetchingNextPage = false
  history.fetchNextPage.mockClear()
})
afterEach(() => {
  apps.forEach((app) => app.unmount())
  apps = []
})

describe("useRecordActivities' olderEmails", () => {
  it('has more while the record has older emails of its own', () => {
    expect(visit({ has_more_emails: true }).olderEmails.hasMore).toBe(true)
  })

  it('has more while a lending record has older emails', () => {
    expect(visit({ more_emails_from: [lead] }).olderEmails.hasMore).toBe(true)
  })

  it('has none when only older milestones are left', () => {
    expect(visit({ has_more_milestones: true }).olderEmails.hasMore).toBe(false)
  })

  it('fetches through the history paging and shows its loading', () => {
    const { olderEmails } = visit({ has_more_emails: true })
    olderEmails.fetch()
    expect(history.fetchNextPage).toHaveBeenCalled()
    history.isFetchingNextPage = true
    expect(olderEmails.isLoading).toBe(true)
  })

  it("shows the loading of a lending record's page", () => {
    const { olderEmails, timeline } = visit({ more_emails_from: [lead] })
    timeline.data = []
    olderEmails.fetch()
    expect(olderEmails.isLoading).toBe(true)
  })

  it('stays without more after a reload once paged to the end', () => {
    const { olderEmails, timeline } = visit({
      activities: [email('e3')],
      has_more_emails: false,
    })
    // the older page is loaded, and the reload's first page says "more"
    timeline.data = [email('e3'), email('e4'), email('e1')]
    timeline.options.onSuccess({
      activities: [email('e3'), email('e4')],
      has_more_emails: true,
    })
    expect(olderEmails.hasMore).toBe(false)
  })
})

describe('hasOlderOwnEmails', () => {
  const response = { activities: [email('e3')] }

  it('finds own emails from older pages', () => {
    expect(hasOlderOwnEmails([email('e3'), email('e1')], response)).toBe(true)
  })

  it('leaves out the first page and lent emails', () => {
    const lent = email('l1', { from_record: lead })
    expect(hasOlderOwnEmails([email('e3'), lent], response)).toBe(false)
  })
})
