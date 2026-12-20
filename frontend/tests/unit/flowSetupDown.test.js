import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'

vi.mock('frappe-ui', () => ({
  Button: {
    setup:
      (_, { attrs }) =>
      () =>
        h('button', attrs),
  },
}))

const { default: FlowSetupDown } = await import(
  '@/components/FlowSetup/FlowSetupDown.vue'
)

let app
function mountDown(open) {
  const setup = {
    state: reactive({ down: true, busy: false, open }),
    isCompleted: { value: false },
    tryAgain: vi.fn(),
    setUpMyself: vi.fn(),
  }
  const root = document.createElement('div')
  app = createApp(FlowSetupDown)
  app.config.globalProperties.__ = (text) => text
  app.provide('flowSetup', setup)
  app.mount(root)
  return { setup, root }
}

const tryAgain = (root) => root.querySelector('button[label="Try again"]')

afterEach(() => app?.unmount())

describe('FlowSetupDown', () => {
  it('makes Try again the solid button only while no piece is open', async () => {
    const { setup, root } = mountDown(null)
    expect(tryAgain(root).getAttribute('variant')).toBe('solid')
    setup.state.open = { key: 'sample_data' }
    await nextTick()
    expect(tryAgain(root).getAttribute('variant')).toBe('subtle')
  })
})
