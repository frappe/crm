// A record this tab deleted stays marked until the marker expires, so every
// refetch the delete's doc_update causes is skipped, not only the first.
import { describe, expect, it, vi } from 'vitest'
const resourceOptions = vi.hoisted(() => ({}))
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
vi.mock('@/utils/fieldTransforms', () => ({ findMissingMandatory: () => [] }))
vi.mock('@/utils/whatsappRecipient', () => ({
  CONFIRM_RECIPIENT_CHANGE: {},
  confirmRecipientChange: vi.fn(),
  isRecipientChangeRefusal: () => false,
}))

vi.mock('frappe-ui', async () => {
  const { reactive } = await import('vue')
  return {
    call: vi.fn(),
    toast: { error: vi.fn(), success: vi.fn() },
    createResource: () => ({}),
    createDocumentResource: (options) => {
      Object.assign(resourceOptions, options)
      return reactive({ doc: null, get: { fetched: false }, save: {} })
    },
  }
})

import {
  isDocumentDeleted,
  markDocumentAsDeleted,
  useDocument,
} from '@/data/document'

describe('useDocument for a record this tab deleted', () => {
  it('keeps the deletion marker after swallowing a refetch error', () => {
    const { error } = useDocument('GR Contract', 'GRC-deleted')
    markDocumentAsDeleted('GR Contract', 'GRC-deleted')

    resourceOptions.onError({ exc_type: 'DoesNotExistError', messages: [] })

    expect(error.value).toBe('')
    expect(isDocumentDeleted('GR Contract', 'GRC-deleted')).toBe(true)
  })
})
