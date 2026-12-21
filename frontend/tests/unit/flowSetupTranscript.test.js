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
  default: defineComponent({
    props: ['message'],
    setup(props, { slots }) {
      return () => h('p', [props.message.text, slots.end?.()])
    },
  }),
}))
vi.mock('@/components/FlowSetup/steps', () => {
  const section = (key) => ({ key, piece: key, label: () => key })
  return {
    getSection: section,
    getPiece: (key) => ({
      section: key,
      kind: key === 'ready' ? 'end' : 'step',
      say: { change: () => '' },
      piece: stub('form', `${key} piece`),
    }),
  }
})

const { default: FlowSetupTranscript } = await import(
  '@/components/FlowSetup/FlowSetupTranscript.vue'
)

let app
let root
function mountTranscript({ open, done, messages, ...overrides }) {
  const state = reactive({
    messages: messages ?? [
      { id: 1, kind: 'ok', section: 'website', text: '' },
      { id: 2, kind: 'flow', section: 'pipeline', text: 'Deal stages' },
    ],
    open,
    steps: {},
  })
  const setup = {
    state,
    openSection: computed(() => state.open?.key),
    getSubStepAction: () => null,
    setAsideSubStep: computed(() => null),
    isDone: (key) => done.includes(key),
    status: { data: {} },
    startChange: vi.fn(),
    cancelChange: vi.fn(),
    isSetAside: (section) =>
      Boolean(state.open?.change) && state.open.resume === section,
    ...overrides,
  }
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(FlowSetupTranscript)
  app.config.globalProperties.__ = __
  app.provide('flowSetup', setup)
  app.mount(root)
  return nextTick().then(() => setup)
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

  it('switches back to the step a Change set aside from its line', async () => {
    const setup = await mountTranscript({
      open: { key: 'website', change: true, resume: 'pipeline' },
      done: ['website'],
    })
    const line = [...root.querySelectorAll('.group')].find(
      (entry) =>
        !entry.closest('[inert]') && entry.textContent.includes('pipeline'),
    )
    line.click()
    expect(setup.cancelChange).toHaveBeenCalledOnce()
  })

  it("opens a line's exchange when no Change set its step aside", async () => {
    const setup = await mountTranscript({
      open: { key: 'website', change: true, resume: 'ready' },
      done: ['website', 'pipeline'],
    })
    const line = [...root.querySelectorAll('.group')].find(
      (entry) =>
        !entry.closest('[inert]') && entry.textContent.includes('pipeline'),
    )
    line.click()
    await nextTick()
    expect(setup.cancelChange).not.toHaveBeenCalled()
    expect(
      line.querySelector('[aria-expanded]').getAttribute('aria-expanded'),
    ).toBe('true')
  })

  it('drops the piece it switches from at once, so the new one rises in its place', async () => {
    const setup = await mountTranscript({
      open: { key: 'website', change: true, resume: 'pipeline' },
      done: ['website'],
    })
    setup.state.open = { key: 'pipeline' }
    await nextTick()
    const pieces = [...root.querySelectorAll('form')]
    expect(pieces.map((piece) => piece.textContent)).toEqual(['pipeline piece'])
  })

  describe('sub-steps', () => {
    // Leads: Channels and Email are done, the form is open
    const LEADS = [
      {
        id: 1,
        kind: 'flow',
        section: 'leads',
        piece: 'channels',
        text: 'How?',
      },
      {
        id: 2,
        kind: 'ok',
        section: 'leads',
        piece: 'channels',
        text: 'Leads come from Email',
      },
      {
        id: 3,
        kind: 'ok',
        section: 'leads',
        piece: 'email',
        text: 'Old inbox',
      },
      {
        id: 4,
        kind: 'ok',
        section: 'leads',
        piece: 'email',
        text: 'Email skipped for now',
      },
      { id: 5, kind: 'flow', section: 'leads', piece: 'form', text: 'Form?' },
    ]
    const line = (text) =>
      [...root.querySelectorAll('p')].find((entry) =>
        entry.textContent.startsWith(text),
      )

    it("offers Change on each sub-step's newest result line, and reopens it", async () => {
      const setup = await mountTranscript({
        open: { key: 'form' },
        done: [],
        messages: LEADS,
        openSection: computed(() => 'leads'),
        getSubStepAction: (piece) => (piece === 'form' ? null : 'change'),
      })
      expect(line('Old inbox').querySelector('button')).toBeNull()
      expect(line('Leads come from').querySelector('button').textContent).toBe(
        'Change',
      )
      line('Email skipped').click()
      expect(setup.startChange).toHaveBeenCalledWith('email')
      expect(line('Form?').className).not.toContain('cursor-pointer')
    })

    it('marks the sub-step Changing and goes back to the one set aside', async () => {
      const setup = await mountTranscript({
        open: { key: 'email', change: true, resume: 'form' },
        done: [],
        messages: [
          ...LEADS,
          {
            id: 6,
            kind: 'flow',
            section: 'leads',
            piece: 'email',
            text: 'Changing your inbox.',
          },
        ],
        openSection: computed(() => 'leads'),
        getSubStepAction: (piece) =>
          piece === 'email' ? 'changing' : 'change',
        setAsideSubStep: computed(() => 'form'),
      })
      expect(line('Email skipped').querySelector('mark').textContent).toBe(
        'Changing',
      )
      const aside = line('Form?').nextElementSibling
      expect(aside.textContent).toContain('In progress')
      expect(aside.nextElementSibling.textContent).toBe('Changing your inbox.')
      aside.click()
      expect(setup.cancelChange).toHaveBeenCalledOnce()
    })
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
