import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'

const { call, openEmail, openEmailTemplates, getEmailDraft } = vi.hoisted(
  () => ({
    call: vi.fn(),
    openEmail: vi.fn(),
    openEmailTemplates: vi.fn(),
    getEmailDraft: vi.fn(),
  }),
)

vi.mock('frappe-ui', () => ({ call }))
vi.mock('@framework/ui/components/Composer', () => ({
  getEmailDraft,
  openEmail,
  openEmailTemplates,
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    getUser: () => ({ name: 'jane', email: 'jane@example.com' }),
  }),
}))

const {
  getSenders,
  getUnsubscribedEmails,
  notifyEmailSent,
  onRecordEmailSent,
  openEmailTemplatePicker,
  openRecordEmail,
} = await import('@/composables/recordEmail')

const lead = { name: 'CRM-LEAD-0001', email: 'lead@example.com' }

function userWithAccounts(...accounts) {
  call.mockResolvedValue({
    user_emails: accounts.map(([email_id, email_account, enable_outgoing]) => ({
      email_id,
      email_account,
      enable_outgoing,
    })),
  })
}

describe('openRecordEmail', () => {
  beforeEach(() => {
    openEmail.mockReset()
    getEmailDraft.mockReset()
  })

  it("starts a new email to the record's own address", () => {
    openRecordEmail('CRM Lead', lead)
    expect(openEmail).toHaveBeenCalledWith('CRM Lead', 'CRM-LEAD-0001', {
      to: ['lead@example.com'],
    })
  })

  it('reopens a waiting draft with a recipient as it is', () => {
    getEmailDraft.mockReturnValue({ to: ['someone@example.com'] })
    openRecordEmail('CRM Lead', lead)
    expect(openEmail).toHaveBeenCalledWith('CRM Lead', 'CRM-LEAD-0001', {})
  })

  it("gives a draft with no recipient the record's own address", () => {
    getEmailDraft.mockReturnValue({ content: '<p>Imported draft</p>', to: [] })
    openRecordEmail('CRM Lead', lead)
    expect(openEmail).toHaveBeenCalledWith('CRM Lead', 'CRM-LEAD-0001', {
      to: ['lead@example.com'],
    })
  })

  it('reopens a forward with no recipient as it is', () => {
    getEmailDraft.mockReturnValue({ quoted: '<p>Forwarded</p>', to: [] })
    openRecordEmail('CRM Lead', lead)
    expect(openEmail).toHaveBeenCalledWith('CRM Lead', 'CRM-LEAD-0001', {})
  })

  it("puts a contact's address in To, over a draft's", () => {
    getEmailDraft.mockReturnValue({ to: ['someone@example.com'] })
    openRecordEmail('CRM Deal', { name: 'D-1' }, 'ada@example.com')
    expect(openEmail).toHaveBeenCalledWith('CRM Deal', 'D-1', {
      to: ['ada@example.com'],
    })
  })

  it('ignores a click event passed as the recipient', () => {
    openRecordEmail('ToDo', { name: 'T-1' }, new Event('click'))
    expect(openEmail).toHaveBeenCalledWith('ToDo', 'T-1', {})
  })
})

describe('getUnsubscribedEmails', () => {
  it("asks CRM which recipients opted out of the record's emails", async () => {
    call.mockReset().mockResolvedValue(['ada@example.com'])
    const emails = ['ada@example.com', 'bob@example.com']
    expect(await getUnsubscribedEmails('Contact', 'Ada', emails)).toEqual([
      'ada@example.com',
    ])
    expect(call).toHaveBeenCalledWith(
      'crm.api.activity.get_unsubscribed_emails',
      {
        emails,
        doctype: 'Contact',
        name: 'Ada',
      },
    )
  })
})

describe('getSenders', () => {
  it('lists the accounts that can send', async () => {
    userWithAccounts(
      ['jane@example.com', 'Jane', 1],
      ['inbox@example.com', 'Inbox', 0],
    )
    expect(await getSenders()).toEqual([
      { email: 'jane@example.com', label: 'Jane' },
    ])
  })
})

describe('onRecordEmailSent', () => {
  it("runs for the record's own emails while its page lives", () => {
    const callback = vi.fn()
    const scope = effectScope()
    scope.run(() => onRecordEmailSent('CRM Lead', 'CRM-LEAD-0001', callback))

    notifyEmailSent({ doctype: 'CRM Lead', name: 'CRM-LEAD-0002' })
    expect(callback).not.toHaveBeenCalled()
    notifyEmailSent({ doctype: 'CRM Lead', name: 'CRM-LEAD-0001' })
    expect(callback).toHaveBeenCalledTimes(1)

    scope.stop()
    notifyEmailSent({ doctype: 'CRM Lead', name: 'CRM-LEAD-0001' })
    expect(callback).toHaveBeenCalledTimes(1)
  })
})

describe('openEmailTemplatePicker', () => {
  it("asks the record's writer for its template picker", async () => {
    await openEmailTemplatePicker('CRM Lead', 'CRM-LEAD-0001')
    expect(openEmailTemplates).toHaveBeenCalledWith('CRM Lead', 'CRM-LEAD-0001')
  })
})
