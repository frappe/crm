import { createApp, h, nextTick, ref } from 'vue'

const state = vi.hoisted(() => ({ enrich: vi.fn(), confirmUndo: vi.fn() }))
vi.mock('@/components/EnrichFromWebsite.vue', async () => {
  const { defineComponent, h, ref } = await import('vue')
  return {
    default: defineComponent({
      props: { website: String },
      setup(props, { expose }) {
        state.running = ref(false)
        state.canUndo = ref(false)
        expose({
          enrich: state.enrich,
          confirmUndo: state.confirmUndo,
          hasWebsite: Boolean(props.website),
          running: state.running,
          canUndo: state.canUndo,
          undoing: false,
        })
        return () => h('button')
      },
    }),
  }
})

const { EnrichAction, getEnrichCommands } = await import(
  '@/components/enrichAction'
)

const RECORD = { doctype: 'CRM Lead', docname: 'L-1' }

function mount(doc) {
  const shown = ref(true)
  const app = createApp({
    render: () =>
      shown.value
        ? h(EnrichAction, { doctype: 'CRM Lead', docname: 'L-1', doc })
        : null,
  })
  app.mount(document.createElement('div'))
  return { app, shown }
}

describe('getEnrichCommands', () => {
  it("runs the header's Enrich button", () => {
    const { app } = mount({ website: 'acme.com' })
    const [enrich] = getEnrichCommands(RECORD)
    expect(enrich).toMatchObject({
      label: 'Enrich from website',
      disabled: false,
    })
    enrich.run()
    expect(state.enrich).toHaveBeenCalled()
    app.unmount()
  })

  it('greys Enrich with its reason, and offers Undo after a run', async () => {
    const { app } = mount({})
    expect(getEnrichCommands(RECORD)[0]).toMatchObject({
      disabled: true,
      note: 'Add website to auto enrich',
    })
    state.canUndo.value = true
    await nextTick()
    expect(getEnrichCommands(RECORD).map((c) => c.label)).toContain(
      'Undo enrichment',
    )
    app.unmount()
  })

  it('has none once the button is gone, as on a phone', async () => {
    const { app, shown } = mount({ website: 'acme.com' })
    shown.value = false
    await nextTick()
    expect(getEnrichCommands(RECORD)).toEqual([])
    app.unmount()
  })
})
