// A replaced file field deletes its old file through crm.api.record.delete_attachment.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const createResource = vi.fn()
vi.mock('frappe-ui', () => ({ createResource }))

const { useAttachments } = await import('@/composables/useAttachments')

describe('useAttachments', () => {
  beforeEach(() => createResource.mockClear())

  it('deletes a replaced file with the record name', () => {
    const { trackOldFile, processPendingDeletions } = useAttachments(
      'CRM Deal',
      'CRM-DEAL-0001',
    )
    trackOldFile('/private/files/old.pdf', '/private/files/new.pdf')
    processPendingDeletions()

    expect(createResource).toHaveBeenCalledOnce()
    expect(createResource.mock.calls[0][0]).toMatchObject({
      url: 'crm.api.record.delete_attachment',
      params: {
        doctype: 'CRM Deal',
        name: 'CRM-DEAL-0001',
        file_url: '/private/files/old.pdf',
      },
    })
  })

  it('keeps a file that is not replaced', () => {
    const { trackOldFile, processPendingDeletions } = useAttachments(
      'CRM Deal',
      'CRM-DEAL-0002',
    )
    trackOldFile('/private/files/same.pdf', '/private/files/same.pdf')
    processPendingDeletions()

    expect(createResource).not.toHaveBeenCalled()
  })
})
