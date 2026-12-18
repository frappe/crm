// A changed page script waits for a full load until no record holds unsaved changes.
vi.mock('@/data/script', () => ({
  getScript: () => ({ setupScript: vi.fn(), scripts: {} }),
}))
vi.mock('@/stores/global', () => ({ globalStore: () => ({}) }))
vi.mock('@/stores/meta', () => ({
  getMeta: () => ({ doctypeMeta: { value: { fields: [] } } }),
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
    createDocumentResource: () =>
      reactive({
        doc: null,
        originalDoc: null,
        isDirty: false,
        get: { fetched: false },
        save: { submit: vi.fn() },
      }),
  }
})

import { hasUnsavedDocuments, useDocument } from '@/data/document'

describe('hasUnsavedDocuments', () => {
  it('is true only while a loaded record has unsaved changes', () => {
    const { document: saved } = useDocument('CRM Deal', 'DEAL-saved')
    const { document: edited } = useDocument('CRM Lead', 'LEAD-edited')
    useDocument('CRM Deal')
    expect(hasUnsavedDocuments()).toBe(false)

    edited.isDirty = true
    expect(hasUnsavedDocuments()).toBe(true)

    edited.isDirty = false
    saved.isDirty = false
    expect(hasUnsavedDocuments()).toBe(false)
  })
})
