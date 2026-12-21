import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, reactive } from 'vue'

vi.mock('frappe-ui', () => ({
  // the row's visuals; PieceChoices wraps it in a native button
  ItemListRow: defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('div', [slots.prefix?.(), slots.default?.()]),
  }),
  LoadingIndicator: defineComponent({
    setup: () => () => h('i', { 'data-loading': '' }),
  }),
}))

const { default: SampleDataPiece } = await import(
  '@/components/FlowSetup/pieces/SampleDataPiece.vue'
)

let app
function mount(sampleData = 'none') {
  const setup = {
    state: reactive({
      busy: false,
      removingSamples: false,
      steps: {},
      open: { key: 'sample_data' },
    }),
    status: reactive({ data: { sample_data: sampleData } }),
    finishPiece: vi.fn(() => Promise.resolve(true)),
    addSampleData: vi.fn(() => Promise.resolve(true)),
    removeSampleData: vi.fn(() => Promise.resolve(true)),
  }
  const root = document.createElement('div')
  app = createApp({ render: () => h(SampleDataPiece) })
  app.config.globalProperties.__ = __
  app.provide('flowSetup', setup)
  app.mount(root)
  const rows = [...root.querySelectorAll('button')]
  return { setup, root, rows }
}

afterEach(() => app?.unmount())

describe('Sample data piece', () => {
  it('offers sample data as two one-line rows', () => {
    const { rows } = mount()
    expect(rows.map((row) => row.textContent)).toEqual([
      'Add sample data',
      'Start with an empty CRM',
    ])
  })

  it('adds sample data, then folds at once while the job runs', async () => {
    const { setup, rows } = mount()
    rows[0].click()
    await nextTick()
    await nextTick()
    expect(setup.addSampleData).toHaveBeenCalled()
    expect(setup.finishPiece).toHaveBeenCalledWith('sample_data', {
      line: 'Adding sample data',
      status: 'done',
    })
  })

  it('stays open when adding fails', async () => {
    const { setup, rows } = mount()
    setup.addSampleData.mockResolvedValue(false)
    rows[0].click()
    await nextTick()
    await nextTick()
    expect(setup.finishPiece).not.toHaveBeenCalled()
  })

  it('starts empty as a skipped step', () => {
    const { setup, rows } = mount()
    rows[1].click()
    expect(setup.addSampleData).not.toHaveBeenCalled()
    expect(setup.finishPiece).toHaveBeenCalledWith('sample_data', {
      line: 'Start with an empty CRM',
      status: 'skipped',
    })
  })

  it("keeps or removes guided Setup's sample data", async () => {
    const { setup, rows } = mount('ready')
    expect(rows.map((row) => row.textContent)).toEqual([
      'Keep sample data',
      'Remove it',
    ])
    rows[1].click()
    await nextTick()
    await nextTick()
    expect(setup.removeSampleData).toHaveBeenCalled()
    expect(setup.finishPiece).toHaveBeenCalledWith('sample_data', {
      line: 'Sample data removed',
      status: 'skipped',
    })
  })

  it('keeps the sample data as a done step', () => {
    const { setup, rows } = mount('creating')
    rows[0].click()
    expect(setup.removeSampleData).not.toHaveBeenCalled()
    expect(setup.finishPiece).toHaveBeenCalledWith('sample_data', {
      line: 'Sample data kept',
      status: 'done',
    })
  })

  it('shows a spinner on Remove while it runs, and takes no other pick', async () => {
    const { setup, root, rows } = mount('ready')
    setup.state.busy = setup.state.removingSamples = true
    await nextTick()
    expect(root.querySelectorAll('[data-loading]')).toHaveLength(1)
    expect(rows.every((row) => row.disabled)).toBe(true)
  })
})
