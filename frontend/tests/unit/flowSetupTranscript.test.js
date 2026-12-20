import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  reactive,
} from 'vue'

const stub = (tag, text) =>
  defineComponent({
    props: ['label', 'message'],
    setup(props) {
      return () => h(tag, props.label ?? props.message?.text ?? text)
    },
  })

vi.mock('frappe-ui', () => ({
  Badge: stub('mark'),
  Button: stub('button'),
}))
vi.mock('@/components/Icons/FlowIcon.vue', () => ({ default: stub('i') }))
vi.mock('@/components/FlowSetup/FlowSetupDown.vue', () => ({
  default: stub('div'),
}))
vi.mock('@/components/FlowSetup/FlowSetupMessage.vue', () => ({
  default: stub('p'),
}))
vi.mock('@/components/FlowSetup/steps', () => {
  const section = (key) => ({ key, piece: key, label: () => key })
  return {
    getSection: section,
    getPiece: (key) => ({
      section: key,
      change: () => '',
      component: stub('form', `${key} piece`),
    }),
  }
})

const { default: FlowSetupTranscript } =
  await import('@/components/FlowSetup/FlowSetupTranscript.vue')

let app
let root
function mountTranscript({ open, done }) {
  const state = reactive({
    messages: [
      { id: 1, kind: 'ok', section: 'website', text: '' },
      { id: 2, kind: 'flow', section: 'pipeline', text: 'Deal stages' },
    ],
    open,
    steps: {},
  })
  const setup = {
    state,
    openSection: computed(() => state.open?.key),
    isDone: (key) => done.includes(key),
    status: { data: {} },
    startChange: vi.fn(),
  }
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(FlowSetupTranscript)
  app.config.globalProperties.__ = __
  app.provide('flowSetup', setup)
  app.mount(root)
  return nextTick()
}

afterEach(() => {
  app?.unmount()
  root?.remove()
})

describe('FlowSetupTranscript', () => {
  it('marks a done step Changing while its piece is open again', async () => {
    await mountTranscript({
      open: { key: 'pipeline', change: true },
      done: ['website', 'pipeline'],
    })
    expect(root.querySelector('mark')?.textContent).toBe('Changing')
  })

  it('does not mark an extra opened from Ready, which was never done', async () => {
    await mountTranscript({
      open: { key: 'pipeline', change: true },
      done: ['website'],
    })
    expect(root.querySelector('mark')).toBeNull()
    expect(root.textContent).toContain('Deal stages')
  })

  it('starts every step line with its label, with or without an exchange', async () => {
    await mountTranscript({
      open: { key: 'website', change: true },
      done: ['website', 'pipeline'],
    })
    const lines = [...root.querySelectorAll('.group')].filter(
      (line) => !line.closest('[inert]'),
    )
    expect(
      lines.map((line) => line.firstElementChild.textContent.trim()),
    ).toEqual(['website', 'pipeline'])
    // only the line with an exchange has a chevron, after its summary
    expect(lines[0].querySelector('button[aria-expanded]')).toBeNull()
    expect(lines[1].children[2].getAttribute('aria-expanded')).toBe('false')
  })

  it('sets the open piece apart in an outline', async () => {
    await mountTranscript({ open: { key: 'pipeline' }, done: ['website'] })
    const piece = root.querySelector('form')
    expect(piece.parentElement.className).toContain('border')
  })

  it('leaves Ready, the end page, without an outline', async () => {
    await mountTranscript({ open: { key: 'ready' }, done: ['website'] })
    const piece = root.querySelector('form')
    expect(piece.parentElement.className).not.toContain('border')
  })
})
