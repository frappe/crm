// A record frappe-ui reads from IndexedDB is drawn as saved, not as edited.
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

import { useDocument } from '@/data/document'
import { nextTick } from 'vue'

describe('useDocument with a record cached in IndexedDB', () => {
  it('keeps the cached record as its original, so it is not dirty', async () => {
    const { document } = useDocument('GR Contract', 'GRC-cached')
    // what frappe-ui's getLocal does: the doc, with no originalDoc
    document.doc = { name: 'GRC-cached', party: 'Acme' }
    document.isDirty = true
    await nextTick()
    expect(document.originalDoc).toEqual({ name: 'GRC-cached', party: 'Acme' })
    expect(document.isDirty).toBe(false)

    document.doc.party = 'Globex'
    await nextTick()
    expect(document.originalDoc.party).toBe('Acme')
  })
})
