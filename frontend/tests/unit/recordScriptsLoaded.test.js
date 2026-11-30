// useDocument marks a record `scriptsLoaded` once its scripts' onLoad and
// onRender finished, or failed; the record page holds its tabs until then.
const { setupScript } = vi.hoisted(() => ({ setupScript: vi.fn() }))
// failLoading: the scripts fail to load; not as a mock's rejection, which
// vitest reports as a test error even when the code handles it
let failLoading = false
vi.mock('@/data/script', () => ({
  getScript: () => ({
    setupScript: async (...args) => {
      if (failLoading) throw new Error('offline')
      return setupScript(...args)
    },
    scripts: {},
  }),
}))
vi.mock('@/stores/meta', () => ({ getMeta: () => ({ doctypeMeta: {} }) }))
vi.mock('@/composables/useAttachments', () => ({
  useAttachments: () => ({
    trackOldFile: vi.fn(),
    processPendingDeletions: vi.fn(),
  }),
}))
vi.mock('@/utils', () => ({
  runSequentially: async (tasks) => {
    for (const task of tasks) await task()
  },
  parseAssignees: (d) => d,
  sanitizeText: (t) => t,
}))
vi.mock('@/utils/fieldTransforms', () => ({ findMissingMandatory: () => [] }))
vi.mock('@/utils/whatsappRecipient', () => ({
  CONFIRM_RECIPIENT_CHANGE: {},
  confirmRecipientChange: vi.fn(),
  isRecipientChangeRefusal: () => false,
}))
vi.mock('frappe-ui', () => ({
  call: vi.fn(),
  toast: { error: vi.fn() },
  createResource: () => ({}),
  createDocumentResource: () => ({ doc: null, save: { submit: vi.fn() } }),
}))

import { useDocument } from '@/data/document'

// a promise the test resolves or rejects by hand
function deferred() {
  let resolve, reject
  const promise = new Promise((...args) => ([resolve, reject] = args))
  return { promise, resolve, reject }
}

function controller(hooks) {
  return { _className: 'GRContract', ...hooks }
}

beforeEach(() => {
  setupScript.mockReset()
  failLoading = false
})

describe('scriptsLoaded on a record', () => {
  it('turns true only after onLoad and onRender finish', async () => {
    const load = deferred()
    setupScript.mockResolvedValue([
      controller({ onLoad: () => load.promise, onRender: () => {} }),
    ])
    const { document, setupFormScript } = useDocument('GR Contract', 'GRC-1')

    const running = setupFormScript()
    await vi.waitFor(() => expect(setupScript).toHaveBeenCalled())
    expect(document.scriptsLoaded).toBeFalsy()

    load.resolve()
    await running
    expect(document.scriptsLoaded).toBe(true)
  })

  it('turns true when the record has no scripts', async () => {
    setupScript.mockResolvedValue(null)
    const { document, setupFormScript } = useDocument('GR Contract', 'GRC-2')
    await setupFormScript()
    expect(document.scriptsLoaded).toBe(true)
  })

  it('turns true, and logs, when onLoad throws while onRender still runs', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const render = deferred()
    setupScript.mockResolvedValue([
      controller({
        onLoad: () => Promise.reject(new Error('boom')),
        onRender: () => render.promise,
      }),
    ])
    const { document, setupFormScript } = useDocument('GR Contract', 'GRC-3')

    const running = setupFormScript()
    // onLoad has failed by now; onRender may still set tabOrder, so the tabs wait
    await new Promise((resolve) => setTimeout(resolve))
    expect(document.scriptsLoaded).toBeFalsy()
    render.resolve()
    await running
    expect(document.scriptsLoaded).toBe(true)
    expect(error).toHaveBeenCalledWith(
      'CRM Script: GR Contract form script failed',
      expect.any(Error),
    )
    error.mockRestore()
  })

  it('turns true when the scripts fail to load', async () => {
    failLoading = true
    const { document, setupFormScript } = useDocument('GR Contract', 'GRC-4')
    await expect(setupFormScript()).rejects.toThrow('offline')
    expect(document.scriptsLoaded).toBe(true)
  })

  it('stays true on a later visit, which does not run the scripts again', async () => {
    setupScript.mockResolvedValue([controller({ onLoad: () => {} })])
    const first = useDocument('GR Contract', 'GRC-5')
    await first.setupFormScript()
    const again = useDocument('GR Contract', 'GRC-5')
    await again.setupFormScript()
    expect(setupScript).toHaveBeenCalledOnce()
    expect(again.document.scriptsLoaded).toBe(true)
  })
})
