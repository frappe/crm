import { beforeEach, describe, expect, it, vi } from 'vitest'

// useDocument's checkModified save: values go to crm.api.record.update_record
// with their loaded values, and a refused stale save is kept as `conflict`.
vi.mock('@/data/script', () => ({
  getScript: () => ({ setupScript: vi.fn(), scripts: {} }),
}))
vi.mock('@/stores/global', () => ({ globalStore: () => ({}) }))
vi.mock('@/stores/meta', () => ({
  getMeta: () => ({
    doctypeMeta: {
      value: {
        fields: [
          { fieldname: 'party', fieldtype: 'Data' },
          { fieldname: 'total', fieldtype: 'Currency', read_only: 1 },
        ],
      },
    },
  }),
}))
vi.mock('@/composables/useAttachments', () => ({
  useAttachments: () => ({
    trackOldFile: vi.fn(),
    processPendingDeletions: vi.fn(),
  }),
}))
vi.mock('@/composables/settings', () => ({
  showSettings: { value: false },
  activeSettingsPage: { value: '' },
}))
vi.mock('@/utils', () => ({
  runSequentially: vi.fn(),
  parseAssignees: (d) => d,
  sanitizeText: (t) => t,
}))
vi.mock('@/utils/fieldTransforms', () => ({ findMissingRequired: () => [] }))
const { confirmRecipientChange } = vi.hoisted(() => ({
  confirmRecipientChange: vi.fn(),
}))
vi.mock('@/utils/whatsappRecipient', () => ({
  CONFIRM_RECIPIENT_CHANGE: { confirm_whatsapp_recipient_change: 1 },
  confirmRecipientChange,
  isRecipientChangeRefusal: (error) =>
    error?.exc_type === 'WhatsAppChatMoveError',
}))

const { toast, call } = vi.hoisted(() => ({
  toast: { error: vi.fn(), success: vi.fn() },
  call: vi.fn(),
}))

vi.mock('frappe-ui', () => ({
  call,
  toast,
  createResource: () => ({}),
  createDocumentResource: (options) => ({
    options,
    doc: null,
    originalDoc: null,
    save: { submit: vi.fn() },
    reload: vi.fn(),
  }),
}))

import { useDocument } from '@/data/document'

function openRecord(name, checkModified = true) {
  const { document } = useDocument('GR Contract', name, { checkModified })
  document.originalDoc = { name, party: 'Acme', total: 10, modified: 'm1' }
  document.doc = { ...document.originalDoc, party: 'Globex', total: 12 }
  return document
}

beforeEach(() => vi.clearAllMocks())

describe('useDocument with checkModified', () => {
  it('saves the writable changes with their loaded values, then reloads', async () => {
    const document = openRecord('GRC-1')
    call.mockResolvedValue('m2')

    await document.save.submit()

    expect(call).toHaveBeenCalledWith('crm.api.record.update_record', {
      doctype: 'GR Contract',
      name: 'GRC-1',
      values: { party: 'Globex' },
      original: { party: 'Acme' },
    })
    expect(document.reload).toHaveBeenCalled()
    expect(document.conflict).toBe(null)
  })

  it('sends null as the loaded value of a field the loaded record lacked', async () => {
    const document = openRecord('GRC-3')
    delete document.originalDoc.party
    call.mockResolvedValue('m2')

    await document.save.submit()

    expect(call.mock.calls[0][1].original).toStrictEqual({ party: null })
  })

  it('keeps a refused stale save as a conflict, with the edit', async () => {
    const document = openRecord('GRC-2')
    call.mockRejectedValue({ exc_type: 'TimestampMismatchError' })

    await document.save.submit()

    expect(document.conflict).toEqual({ values: { party: 'Globex' } })
    expect(document.doc.party).toBe('Globex')
    expect(document.reload).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('applies to a record another caller cached first', async () => {
    useDocument('GR Contract', 'GRC-4')
    const document = openRecord('GRC-4')
    call.mockResolvedValue('m2')

    await document.save.submit()

    expect(call.mock.calls[0][0]).toBe('crm.api.record.update_record')
  })
})

describe('useDocument with checkModified, when the save moves a WhatsApp chat', () => {
  const REFUSAL = { exc_type: 'WhatsAppChatMoveError', messages: ['On lead A'] }

  it('asks, then saves again with the confirmation', async () => {
    const document = openRecord('GRC-5')
    const onSuccess = vi.fn()
    call.mockRejectedValueOnce(REFUSAL).mockResolvedValueOnce('m2')
    confirmRecipientChange.mockResolvedValue(true)

    await document.save.submit(null, { onSuccess })

    expect(confirmRecipientChange).toHaveBeenCalledWith(REFUSAL)
    expect(call.mock.calls[1][1]).toMatchObject({
      values: { party: 'Globex' },
      confirm_whatsapp_recipient_change: 1,
    })
    expect(onSuccess).toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('puts the saved value back when the user backs out', async () => {
    const document = openRecord('GRC-6')
    const onError = vi.fn()
    call.mockRejectedValueOnce(REFUSAL)
    confirmRecipientChange.mockResolvedValue(false)

    await document.save.submit(null, { onError })

    expect(call).toHaveBeenCalledTimes(1)
    expect(document.doc.party).toBe('Acme')
    expect(onError).toHaveBeenCalledWith(REFUSAL)
    expect(toast.error).not.toHaveBeenCalled()
  })
})
