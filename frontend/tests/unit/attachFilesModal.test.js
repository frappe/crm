import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createApp, defineComponent, h, nextTick, reactive, ref } from 'vue'

const state = vi.hoisted(() => ({ call: null, dialogProps: null }))

vi.mock('frappe-ui', () => ({
  useCall: vi.fn((options) => {
    state.call.options = options
    return state.call
  }),
}))

vi.mock('@framework/ui/FileUpload', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    FileUploadDialog: defineComponent({
      inheritAttrs: false,
      setup(_, { attrs }) {
        return () => {
          state.dialogProps = attrs
          return h('div', { 'data-testid': 'dialog' })
        }
      },
    }),
  }
})

const serverDefaults = {
  allowed_file_types: 'pdf\npng\n',
  max_file_size: 1000,
  max_number_of_files: 0,
  make_attachments_public: true,
}

const mounted = []

async function mountModal({ open = true } = {}) {
  const { default: AttachFilesModal } = await import(
    '@/components/Modals/AttachFilesModal.vue'
  )
  const root = document.createElement('div')
  document.body.appendChild(root)
  const show = ref(open)
  const committed = []
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(AttachFilesModal, {
          modelValue: show.value,
          'onUpdate:modelValue': (value) => (show.value = value),
          doctype: 'CRM Deal',
          docname: 'DEAL-001',
          onCommitted: (results) => committed.push(results),
        }),
    }),
  )
  app.config.globalProperties.__ = globalThis.__
  app.mount(root)
  mounted.push(() => {
    app.unmount()
    root.remove()
  })
  await nextTick()
  return { root, show, committed }
}

function isDialogShown(root) {
  return Boolean(root.querySelector('[data-testid="dialog"]'))
}

describe('AttachFilesModal', () => {
  beforeEach(() => {
    state.dialogProps = null
    state.call = reactive({
      data: null,
      error: null,
      fetch: vi.fn(() => {
        state.call.data = { ...serverDefaults }
      }),
    })
  })

  afterEach(() => {
    mounted.splice(0).forEach((unmount) => unmount())
  })

  it('loads the upload settings for its doctype only when opened', async () => {
    const { root, show } = await mountModal({ open: false })
    expect(state.call.options.params()).toEqual({ doctype: 'CRM Deal' })
    expect(state.call.fetch).not.toHaveBeenCalled()
    expect(isDialogShown(root)).toBe(false)

    show.value = true
    await nextTick()
    await nextTick()
    expect(state.call.fetch).toHaveBeenCalledTimes(1)
    expect(isDialogShown(root)).toBe(true)
  })

  it('waits for the settings before showing the dialog', async () => {
    state.call.fetch = vi.fn()
    const { root } = await mountModal()
    expect(isDialogShown(root)).toBe(false)

    state.call.data = { ...serverDefaults }
    await nextTick()
    expect(isDialogShown(root)).toBe(true)
  })

  it('maps the settings onto the dialog restrictions', async () => {
    await mountModal()
    expect(state.dialogProps.restrictions).toEqual({
      allowed_file_types: ['.pdf', '.png'],
      max_file_size: 1000,
      max_number_of_files: null,
    })
  })

  it('starts files public when the doctype makes attachments public', async () => {
    await mountModal()
    expect(state.dialogProps.isPrivate).toBe(false)
  })

  it('starts files private otherwise', async () => {
    state.call.data = { ...serverDefaults, make_attachments_public: false }
    await mountModal()
    expect(state.dialogProps.isPrivate).toBe(true)
  })

  it('titles the phone sheet', async () => {
    await mountModal()
    expect(state.dialogProps.title).toBe('Attach files')
  })

  it('attaches every file to the record', async () => {
    await mountModal()
    expect(state.dialogProps.attachTo).toEqual({
      doctype: 'CRM Deal',
      docname: 'DEAL-001',
    })
    expect(state.dialogProps.multiple).not.toBe(false)
  })

  it('passes on what was uploaded, and nothing when no file was', async () => {
    const { committed } = await mountModal()
    const results = [{ file_url: '/private/files/a.pdf', name: 'f1' }]
    state.dialogProps.onCommitted(results)
    state.dialogProps.onCommitted([])
    expect(committed).toEqual([results])
  })

  it('still opens without limits when the settings fail to load', async () => {
    state.call.fetch = vi.fn(() => {
      state.call.error = new Error('down')
    })
    const { root } = await mountModal()
    await nextTick()
    expect(isDialogShown(root)).toBe(true)
    expect(state.dialogProps.isPrivate).toBe(true)
    expect(state.dialogProps.restrictions.allowed_file_types).toEqual([])
  })
})
