// A record this tab deleted stays marked until the marker expires, so every
// refetch the delete's doc_update causes is skipped, not only the first.
import { describe, expect, it, vi } from 'vitest'
const resourceOptions = vi.hoisted(() => ({}))
const resources = vi.hoisted(() => ({}))
const fetches = vi.hoisted(() => ({}))
// a plain resource's fetch, by url; none leaves the resource unfetched
const resourceFetches = vi.hoisted(() => ({}))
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
    createResource: (options) => ({ fetch: resourceFetches[options.url] }),
    createDocumentResource: (options) => {
      Object.assign(resourceOptions, options)
      // frappe-ui keeps one resource per record, as its own cache does
      const key = `${options.doctype}:${options.name}`
      fetches[key] ??= vi.fn(async () => 'fetched')
      resources[key] ??= reactive({
        doc: null,
        get: { fetched: false, fetch: fetches[key] },
        save: {},
      })
      return resources[key]
    },
  }
})

import { call } from 'frappe-ui'
import {
  deleteDocument,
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

describe('a record deleted from this tab', () => {
  it('is never fetched again, so its doc stays for the page or dialog closing over it', async () => {
    const { document } = useDocument('CRM Task', 'T-gone')
    document.doc = { name: 'T-gone', title: 'Call back' }
    // its first load
    fetches['CRM Task:T-gone'].mockClear()

    await deleteDocument('CRM Task', 'T-gone')
    // the doc_update Frappe sends for the delete, and any reload
    expect(await document.get.fetch()).toEqual(document.doc)
    expect(fetches['CRM Task:T-gone']).not.toHaveBeenCalled()
    expect(document.doc.title).toBe('Call back')
    expect(call).toHaveBeenCalledWith('frappe.client.delete', {
      doctype: 'CRM Task',
      name: 'T-gone',
    })
  })

  it('is fetched again when a record of that name opens later', async () => {
    vi.useFakeTimers()
    useDocument('Contact', 'Jane Doe')
    await deleteDocument('Contact', 'Jane Doe')
    vi.advanceTimersByTime(10000)
    vi.useRealTimers()

    const { document } = useDocument('Contact', 'Jane Doe')
    expect(document.deleted).toBe(false)
    expect(await document.get.fetch()).toBe('fetched')
    expect(fetches['Contact:Jane Doe']).toHaveBeenCalled()
  })
})

describe('a record that does not exist', () => {
  it('loads with no uncaught error, its load error and assignees handled', async () => {
    const missing = Object.assign(new Error('DoesNotExistError'), {
      exc_type: 'DoesNotExistError',
    })
    fetches['FCRM Note:gone'] = vi.fn(async () => {
      throw missing
    })
    resourceFetches['crm.api.record.get_assignees'] = vi.fn(async () => {
      throw missing
    })

    useDocument('FCRM Note', 'gone')
    // an unhandled rejection would fail the run
    await new Promise((resolve) => setTimeout(resolve))

    expect(fetches['FCRM Note:gone']).toHaveBeenCalledTimes(1)
    expect(resourceFetches['crm.api.record.get_assignees']).toHaveBeenCalled()
  })
})
