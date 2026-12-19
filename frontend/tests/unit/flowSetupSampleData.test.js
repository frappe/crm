import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, reactive, ref } from 'vue'

const call = vi.fn()
const toast = vi.hoisted(() => ({ error: vi.fn() }))
vi.mock('frappe-ui', () => ({
  call: (...args) => call(...args),
  toast,
  Button: defineComponent({
    props: ['label', 'loading', 'disabled', 'variant'],
    setup:
      (props, { attrs }) =>
      () =>
        h(
          'button',
          { disabled: props.disabled, onClick: attrs.onClick },
          props.label,
        ),
  }),
}))
const isDemoDataCreated = ref(true)
vi.mock('@/composables/demoData', () => ({
  useDemoData: () => ({ isDemoDataCreated }),
}))
const refreshHome = vi.fn()
vi.mock('@/composables/homeWidget', () => ({ refreshHome }))

const { default: SampleDataPiece } = await import(
  '@/components/FlowSetup/pieces/SampleDataPiece.vue'
)

let app
function mount() {
  const setup = { state: reactive({ busy: false }), finishPiece: vi.fn() }
  const root = document.createElement('div')
  app = createApp({ render: () => h(SampleDataPiece) })
  app.config.globalProperties.__ = __
  app.provide('flowSetup', setup)
  app.mount(root)
  const [remove, keep] = root.querySelectorAll('button')
  return { setup, remove, keep }
}

afterEach(() => {
  app?.unmount()
  call.mockReset()
  toast.error.mockClear()
  refreshHome.mockClear()
  isDemoDataCreated.value = true
})

describe('Sample data piece', () => {
  it('removes the sample data, then folds into one line', async () => {
    let done
    call.mockReturnValue(new Promise((resolve) => (done = resolve)))
    const { setup, remove } = mount()
    remove.click()
    expect(setup.state.busy).toBe(true)
    done()
    await nextTick()
    await nextTick()
    expect(call).toHaveBeenCalledWith('crm.api.settings.discard_demo_data')
    expect(setup.state.busy).toBe(false)
    expect(isDemoDataCreated.value).toBe(false)
    expect(refreshHome).toHaveBeenCalled()
    expect(setup.finishPiece).toHaveBeenCalledWith('sample_data', {
      line: 'Sample data removed',
    })
  })

  it('stays open with an error when removing fails', async () => {
    call.mockRejectedValue({ messages: ['Not allowed'] })
    const { setup, remove } = mount()
    remove.click()
    await nextTick()
    await nextTick()
    expect(toast.error).toHaveBeenCalledWith('Not allowed')
    expect(setup.state.busy).toBe(false)
    expect(isDemoDataCreated.value).toBe(true)
    expect(setup.finishPiece).not.toHaveBeenCalled()
  })

  it('keeps the sample data as a skipped step', () => {
    const { setup, keep } = mount()
    keep.click()
    expect(call).not.toHaveBeenCalled()
    expect(setup.finishPiece).toHaveBeenCalledWith('sample_data', {
      line: 'Sample data kept',
      status: 'skipped',
    })
  })
})
