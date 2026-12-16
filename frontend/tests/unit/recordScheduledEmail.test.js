// A scheduled email's Send now, Edit and Delete act through CRM's APIs and tell the feed to reload.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

const { call, createDialog, openEmail, hasEmailDraft } = vi.hoisted(() => ({
  call: vi.fn(),
  createDialog: vi.fn(),
  openEmail: vi.fn(),
  hasEmailDraft: vi.fn(() => false),
}))
vi.mock('frappe-ui', async (original) => ({
  ...(await original()),
  call,
  toast: { success: vi.fn(), error: vi.fn() },
}))
vi.mock('@/utils/dialogs', () => ({ createDialog }))
vi.mock('@framework/ui/components/Composer', () => ({
  openEmail,
  hasEmailDraft,
}))

import { useScheduledEmailActions } from '@/components/GenericRecord/timeline/scheduledEmail'

afterEach(() => vi.clearAllMocks())

const email = {
  type: 'email',
  key: 'e1',
  data: { name: 'e1', subject: 'Pricing', deliveryStatus: 'Scheduled' },
}

function actions(row = email) {
  const changed = vi.fn()
  const { groups } = useScheduledEmailActions(
    ref({ email: row, doctype: 'CRM Lead', name: 'CRM-LEAD-1' }),
    changed,
  )
  const item = (label) =>
    groups.value[0].items.find((one) => one.label === label)
  return { groups, item, changed }
}

function confirmDialog() {
  createDialog.mock.calls[0][0].actions[0].onClick({ close: vi.fn() })
}

describe('scheduled email actions (CRM copy)', () => {
  it('only a scheduled email has them', () => {
    expect(actions().groups.value).toHaveLength(1)
    const sent = { ...email, data: { ...email.data, deliveryStatus: 'Sent' } }
    expect(actions(sent).groups.value).toEqual([])
  })

  it('Delete asks first, then cancels the email', async () => {
    call.mockResolvedValue({})
    const { item, changed } = actions()
    item('Delete').onClick()
    expect(call).not.toHaveBeenCalled()
    confirmDialog()
    await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce())
    expect(call).toHaveBeenCalledWith(
      'crm.api.activity.cancel_scheduled_email',
      {
        name: 'e1',
      },
    )
  })

  it('Send now asks first, then sends it', async () => {
    call.mockResolvedValue({ send_after: '2026-12-20 10:00:00' })
    const { item, changed } = actions()
    await item('Send now').onClick()
    expect(createDialog.mock.calls[0][0].message).toContain('20 Dec')
    confirmDialog()
    await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce())
    expect(call).toHaveBeenLastCalledWith(
      'crm.api.activity.send_scheduled_email_now',
      { name: 'e1' },
    )
  })

  it('Edit moves it into the writer, unless a draft is open', async () => {
    call.mockResolvedValue({ subject: 'Pricing', recipients: 'a@example.com' })
    const { item } = actions()
    hasEmailDraft.mockReturnValueOnce(true)
    await item('Edit').onClick()
    expect(call).not.toHaveBeenCalled()
    await item('Edit').onClick()
    expect(openEmail).toHaveBeenCalledWith(
      'CRM Lead',
      'CRM-LEAD-1',
      expect.objectContaining({ to: 'a@example.com', subject: 'Pricing' }),
    )
  })
})
