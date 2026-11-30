import { useBackClose } from '@/composables/phone'
import { createApp, defineComponent, h, nextTick, ref } from 'vue'

// the router's hooks, so a test can start and end a navigation
const routerHooks = vi.hoisted(() => ({}))
vi.mock('@/router', () => ({
  default: {
    beforeEach: (hook) => (routerHooks.start = hook),
    afterEach: (hook) => (routerHooks.end = hook),
    onError: (hook) => (routerHooks.fail = hook),
  },
}))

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

  it('unwinds once a navigation that failed ends', async () => {
    const open = ref(true)
    const app = mountLayer(open)
    const go = vi.spyOn(history, 'go').mockImplementation(() => {})
    // the layer closes while a navigation runs; the unwind waits for it
    routerHooks.start()
    open.value = false
    await nextTick()
    await tick()
    await tick()
    expect(go).not.toHaveBeenCalled()
    routerHooks.fail(new Error('chunk failed to load'))
    await tick()
    expect(go).toHaveBeenCalledWith(-1)
    go.mockRestore()
    app.unmount()
  })
})
