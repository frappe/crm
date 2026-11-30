import { useBackClose } from '@/composables/phone'
import { createApp, defineComponent, h, nextTick, ref } from 'vue'

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

function mountLayer(open) {
  const Layer = defineComponent({
    setup() {
      useBackClose(open, () => (open.value = false))
      return () => h('div')
    },
  })
  const app = createApp(Layer)
  app.mount(document.createElement('div'))
  return app
}

describe('useBackClose', () => {
  beforeEach(() => history.replaceState(null, '', '/leads'))

  it('pops its own entry when the layer closes on the same page', async () => {
    const open = ref(true)
    const app = mountLayer(open)
    expect(history.state.backClose).toHaveLength(1)
    const go = vi.spyOn(history, 'go').mockImplementation(() => {})
    open.value = false
    await nextTick()
    await tick()
    await tick()
    expect(go).toHaveBeenCalledWith(-1)
    go.mockRestore()
    app.unmount()
  })

  it('keeps a page that a navigation put on its entry, and drops only the id', async () => {
    const open = ref(true)
    const app = mountLayer(open)
    // the router's replace keeps history.state, ids included
    history.replaceState({ ...history.state }, '', '/deals')
    const go = vi.spyOn(history, 'go').mockImplementation(() => {})
    open.value = false
    await nextTick()
    await tick()
    await tick()
    expect(go).not.toHaveBeenCalled()
    expect(history.state.backClose).toEqual([])
    expect(location.pathname).toBe('/deals')
    go.mockRestore()
    app.unmount()
  })
})
