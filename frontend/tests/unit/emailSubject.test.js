import { getWriterSubject, userEmailSubjects } from '@/composables/emailSubject'

vi.mock('frappe-ui', () => ({ createResource: () => ({ data: null }) }))
vi.mock('@/stores/session', () => ({
  sessionStore: () => ({ user: 'a@x.com' }),
}))

describe('the floating writer subject', () => {
  beforeEach(() => {
    userEmailSubjects.data = null
  })

  it('keeps CRM’s subject for a Lead and a Deal', () => {
    const lead = { name: 'CRM-LEAD-1', lead_name: 'Ada Lovelace' }
    expect(getWriterSubject('CRM Lead', lead)).toBe(
      'Ada Lovelace (#CRM-LEAD-1)',
    )
    userEmailSubjects.data = {
      crm_deal_email_subject: '{{ organization }} deal',
    }
    const deal = { name: 'CRM-DEAL-1', organization: 'Acme' }
    expect(getWriterSubject('CRM Deal', deal)).toBe('Acme deal')
  })

  it('is empty for other doctypes, so the writer uses the record’s title', () => {
    expect(getWriterSubject('Contact', { name: 'Ada Lovelace' })).toBe('')
  })
})
