// Old setupForm scripts run on each visit to a record page, so the helpers
// they keep (deleteDoc, updateField) act on the open page.
import { createApp, defineComponent, nextTick, reactive } from 'vue'

const { setupCustomizations } = vi.hoisted(() => ({
  setupCustomizations: vi.fn(async (_rows, { deleteDoc }) => ({
    actions: [{ label: 'Delete', onClick: deleteDoc }],
    statuses: ['Open'],
  })),
}))
vi.mock('@/utils', () => ({ setupCustomizations }))

import { useSetupFormScripts } from '@/composables/setupFormScripts'

const ROWS = [{ name: 'Old', script: 'function setupForm() {}' }]

function visit(document, scripts, deleteDoc) {
  const app = createApp(
    defineComponent({
      setup() {
        useSetupFormScripts(document, scripts, () => ({ deleteDoc }))
        return () => null
      },
    }),
  )
  app.mount(globalThis.document.createElement('div'))
  return app
}

const flush = () => new Promise((resolve) => setTimeout(resolve))

describe('useSetupFormScripts', () => {
  beforeEach(() => {
    setupCustomizations.mockClear()
  })

  it('waits for the record to load, then runs once', async () => {
    const document = reactive({ get: { loading: true }, doc: null })
    const scripts = reactive({ data: ROWS })
    const app = visit(document, scripts, vi.fn())
    expect(setupCustomizations).not.toHaveBeenCalled()

    document.doc = { name: 'CRM-LEAD-1', status: 'Open' }
    document.get.loading = false
    await flush()
    expect(setupCustomizations).toHaveBeenCalledTimes(1)
    expect(setupCustomizations.mock.calls[0][1].doc.name).toBe('CRM-LEAD-1')
    expect(document._statuses).toEqual(['Open'])

    // a save reloads the record; the scripts do not run again
    document.get.loading = true
    await nextTick()
    document.get.loading = false
    await flush()
    expect(setupCustomizations).toHaveBeenCalledTimes(1)
    app.unmount()
  })

  it("runs again on the next visit, with that page's helpers", async () => {
    const document = reactive({ get: { loading: false }, doc: { name: 'L-1' } })
    const scripts = reactive({ data: ROWS })
    const first = vi.fn()
    visit(document, scripts, first).unmount()
    await flush()

    const second = vi.fn()
    const app = visit(document, scripts, second)
    await flush()
    expect(setupCustomizations).toHaveBeenCalledTimes(2)
    document._actions[0].onClick()
    expect(second).toHaveBeenCalled()
    expect(first).not.toHaveBeenCalled()
    app.unmount()
  })

  it('runs nothing for a doctype with no scripts', async () => {
    const document = reactive({ get: { loading: false }, doc: { name: 'L-1' } })
    visit(document, reactive({ data: [] }), vi.fn()).unmount()
    await flush()
    expect(setupCustomizations).not.toHaveBeenCalled()
  })
})
