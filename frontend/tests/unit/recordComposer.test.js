import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref } from 'vue'

vi.mock('frappe-ui', async () => {
  const { defineComponent } = await import('vue')
  return {
    call: vi.fn(),
    createResource: () => ({ data: '' }),
    toast: { promise: vi.fn(), error: vi.fn(), success: vi.fn() },
    Avatar: defineComponent({ setup: () => () => null }),
  }
})

// the window's own docking and dragging are frappe-ui's; this keeps its slots and mode
vi.mock('frappe-ui/experimental', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    FloatingWindow: defineComponent({
      props: { mode: String },
      emits: ['update:mode'],
      setup(props, { slots, emit, attrs }) {
        const dock = () => emit('update:mode', 'docked')
        const float = () => emit('update:mode', 'floating')
        return () =>
          h('div', { class: attrs.class, 'data-window': props.mode }, [
            slots.header?.({ mode: props.mode, dock, float }),
            slots.default?.(),
          ])
      },
    }),
  }
})

vi.mock('@framework/ui/telemetry', () => ({
  useTelemetry: () => ({ capture: vi.fn() }),
}))
vi.mock('@/utils/dialogs', () => ({ createDialog: vi.fn() }))
vi.mock('@/utils', () => ({
  isContentEmpty: (html) => !html,
  htmlToText: (html) => html.replace(/<[^>]+>/g, ''),
}))
vi.mock('@/composables/emailSubject', () => ({
  getEmailSubject: () => 'Renewal',
  loadUserEmailSubjects: vi.fn(),
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    getUser: () => ({
      name: 'jane@example.com',
      email: 'jane@example.com',
      full_name: 'Jane',
    }),
  }),
}))

// Draft state only; the real editors need tiptap and a session
function editorMock() {
  return async () => {
    const { defineComponent, h, ref } = await import('vue')
    const editor = { commands: { focus: () => {}, setContent: () => {} } }
    return {
      default: defineComponent({
        emits: ['update:content'],
        setup(_, { emit, expose }) {
          expose({
            editor,
            subject: ref(''),
            toEmails: ref(['ada@example.com']),
            write: (html) => emit('update:content', html),
          })
          return () => h('div', { 'data-editor': '' })
        },
      }),
    }
  }
}
vi.mock('@/components/EmailEditor.vue', editorMock())
vi.mock('@/components/CommentBox.vue', editorMock())

const { default: CommunicationArea } = await import(
  '@/components/CommunicationArea.vue'
)
const { default: RecordComposer } = await import(
  '@/components/GenericRecord/RecordComposer.vue'
)

// Registered globally in the app, so the components do not import it
const Button = defineComponent({
  props: { label: String },
  setup:
    (props, { attrs }) =>
    () =>
      h('button', { onClick: attrs.onClick }, props.label),
})

let root, app, composer

async function mountComposer({ canEmail = true } = {}) {
  root = document.createElement('div')
  document.body.appendChild(root)
  const instance = ref(null)
  app = createApp({
    setup: () => () =>
      h(RecordComposer, {
        ref: instance,
        doc: { name: 'TODO-0001' },
        doctype: 'ToDo',
        title: 'Call Ada',
        canEmail,
        shown: true,
      }),
  })
  app.component('Button', Button)
  app.config.globalProperties.__ = (text, values = []) =>
    text.replace(/\{(\d)\}/g, (_, i) => values[i])
  app.config.warnHandler = () => {}
  app.mount(root)
  composer = instance.value
  await nextTick()
}

const pill = () => root.querySelector('[data-composer-pill]')
const writerWindow = () => root.querySelector('[data-composer-window]')
const buttons = () => [...root.querySelectorAll('button')]
const click = (label) =>
  buttons()
    .find((b) => b.textContent === label)
    .click()

describe('RecordComposer', () => {
  afterEach(() => {
    app.unmount()
    root.remove()
    localStorage.clear()
  })

  it('offers a reply to the record, and a comment beside it', async () => {
    await mountComposer()
    expect(pill().textContent).toContain('Reply to Call Ada')
    expect(buttons().map((b) => b.textContent)).toContain('Add a comment')
    // the bar's own Reply / Comment row is gone
    expect(buttons().map((b) => b.textContent)).not.toContain('Reply')
  })

  it('offers only a comment when the doctype takes no email', async () => {
    await mountComposer({ canEmail: false })
    expect(pill().textContent).toContain('Add a comment...')
    expect(buttons().map((b) => b.textContent)).not.toContain('Add a comment')
  })

  it('opens the writer docked in place of the pill', async () => {
    await mountComposer()
    expect(writerWindow().classList).toContain('hidden')
    pill().querySelector('button').click()
    await nextTick()

    expect(pill()).toBeNull()
    expect(writerWindow().classList).not.toContain('hidden')
    expect(writerWindow().textContent).toContain('Email · Call Ada')
  })

  it('shows a waiting draft on the pill and reopens it', async () => {
    localStorage.setItem(
      'commentBoxContent-jane@example.com-ToDo-TODO-0001',
      '<p>Quote by Friday</p>',
    )
    await mountComposer()
    click('Open comment draft')
    await nextTick()

    expect(writerWindow().textContent).toContain('Comment · Call Ada')
    click('Minimize')
    await nextTick()
    // collapsing keeps the draft
    expect(writerWindow().classList).toContain('hidden')
    // the pill shows the draft's opening words
    expect(pill().textContent).toContain('Quote by Friday...')
  })

  it('offers an email draft, and reopens the email writer', async () => {
    localStorage.setItem(
      'emailBoxContent-jane@example.com-ToDo-TODO-0001',
      '<p>Hi Ada</p>',
    )
    await mountComposer()
    click('Open email draft')
    await nextTick()
    expect(writerWindow().textContent).toContain('Email · Call Ada')
  })

  it('keeps the bar on pages that do not pass bar', async () => {
    root = document.createElement('div')
    document.body.appendChild(root)
    app = createApp({
      setup: () => () => h(CommunicationArea, { modelValue: { name: 'L-1' } }),
    })
    app.component('Button', Button)
    app.config.globalProperties.__ = (text) => text
    app.config.warnHandler = () => {}
    app.mount(root)
    await nextTick()
    expect(buttons().map((b) => b.textContent)).toEqual(['Reply', 'Comment'])
  })

  it('previews an email draft by its first line, without the signature', async () => {
    localStorage.setItem(
      'emailBoxContent-jane@example.com-ToDo-TODO-0001',
      '<p>Hi Ada</p><p>The quote is attached.</p><p class="signature">Regards, Jane</p>',
    )
    await mountComposer()
    expect(pill().textContent).toContain('Hi Ada...')
    expect(pill().textContent).not.toContain('Regards')
  })

  it('names a draft that holds only an image', async () => {
    localStorage.setItem(
      'commentBoxContent-jane@example.com-ToDo-TODO-0001',
      '<p><img src="/files/quote.png"></p>',
    )
    await mountComposer()
    expect(pill().textContent).toContain('Open comment draft')
  })

  it('keeps the pill while the writer floats', async () => {
    await mountComposer()
    composer.open('email')
    await nextTick()
    click('Pop out')
    await nextTick()

    expect(writerWindow().dataset.window).toBe('floating')
    expect(pill()).not.toBeNull()
    click('Dock')
    await nextTick()
    expect(pill()).toBeNull()
  })
})
