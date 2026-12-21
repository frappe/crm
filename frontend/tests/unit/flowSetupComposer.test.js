import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, reactive } from 'vue'

vi.mock('frappe-ui', () => ({
  Button: defineComponent({
    props: ['disabled', 'type', 'icon'],
    setup(props, { attrs }) {
      return () =>
        h('button', { ...attrs, type: props.type, disabled: props.disabled })
    },
  }),
}))

const { default: FlowSetupComposer } = await import(
  '@/components/FlowSetup/FlowSetupComposer.vue'
)

let app
let root
function mountComposer(state = {}) {
  const setup = {
    state: reactive({ down: false, typing: false, open: null, ...state }),
    send: vi.fn(),
  }
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(FlowSetupComposer)
  app.config.globalProperties.__ = __
  app.provide('flowSetup', setup)
  app.mount(root)
  return setup
}

async function type(text) {
  const box = root.querySelector('textarea')
  box.value = text
  box.dispatchEvent(new Event('input'))
  await nextTick()
  return box
}

function press(box, init = {}) {
  const event = new KeyboardEvent('keydown', {
    key: 'Enter',
    cancelable: true,
    ...init,
  })
  box.dispatchEvent(event)
  return event
}

afterEach(() => {
  app?.unmount()
  root?.remove()
})

describe('FlowSetupComposer', () => {
  it('sends on Enter and clears the box', async () => {
    const setup = mountComposer()
    const box = await type('  We have two sales teams  ')
    const event = press(box)
    expect(event.defaultPrevented).toBe(true)
    expect(setup.send).toHaveBeenCalledWith('We have two sales teams')
    await nextTick()
    expect(box.value).toBe('')
  })

  it('keeps Shift+Enter as a new line', async () => {
    const setup = mountComposer()
    const box = await type('First line')
    const event = press(box, { shiftKey: true })
    expect(event.defaultPrevented).toBe(false)
    expect(setup.send).not.toHaveBeenCalled()
  })

  it('does not send the Enter that confirms an IME word', async () => {
    const setup = mountComposer()
    const box = await type('こんにちは')
    press(box, { isComposing: true })
    press(box, { keyCode: 229 })
    expect(setup.send).not.toHaveBeenCalled()
  })

  it('sends from the button, and not while Flow answers', async () => {
    const setup = mountComposer({ typing: true })
    await type('Add Ravi')
    const button = root.querySelector('button[type="submit"]')
    expect(button.disabled).toBe(true)
    root.querySelector('form').requestSubmit()
    expect(setup.send).not.toHaveBeenCalled()

    setup.state.typing = false
    await nextTick()
    expect(button.disabled).toBe(false)
    button.click()
    expect(setup.send).toHaveBeenCalledWith('Add Ravi')
  })

  it('is closed while Flow is offline', async () => {
    mountComposer({ down: true })
    await nextTick()
    const box = root.querySelector('textarea')
    expect(box.disabled).toBe(true)
    expect(box.placeholder).toBe('Flow is offline')
  })

  it('asks for what differs under an open piece', async () => {
    const setup = mountComposer({ open: { key: 'team' } })
    await nextTick()
    const box = root.querySelector('textarea')
    expect(box.placeholder).toBe("Or tell Flow what's different")
    setup.state.open = { key: 'ready' }
    await nextTick()
    expect(box.placeholder).toBe('Message Flow')
  })

  it('leaves the solid button to an open piece', async () => {
    const setup = mountComposer()
    await nextTick()
    const button = root.querySelector('button[type="submit"]')
    expect(button.getAttribute('variant')).toBe('solid')
    setup.state.open = { key: 'team' }
    await nextTick()
    expect(button.getAttribute('variant')).toBe('subtle')
  })
})
