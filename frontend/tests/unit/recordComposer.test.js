import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref } from 'vue'

const writer = vi.hoisted(() => ({
  state: null,
  drafts: {},
  closeEmail: vi.fn(),
  openRecordEmail: vi.fn(),
  sentCallbacks: [],
}))

vi.mock('frappe-ui', async () => {
  const { defineComponent } = await import('vue')
  return {
    call: vi.fn(),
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

// the record email writer is @framework/ui's; its dock, open state and drafts are faked here
vi.mock('@framework/ui/components/Composer', async () => {
  const { defineComponent, h, reactive } = await import('vue')
  writer.state = reactive({
    doctype: '',
    name: '',
    open: false,
    floating: false,
  })
  return {
    // the minimized docked writer's pill shows the page's pill actions
    RecordEmailDock: defineComponent({
      props: { doctype: String, name: String },
      setup:
        (props, { slots }) =>
        () =>
          h('div', { 'data-email-dock': `${props.doctype}:${props.name}` }, [
            h('div', { 'data-email-pill': '' }, slots['pill-actions']?.()),
          ]),
    }),
    emailWriterState: writer.state,
    closeEmail: writer.closeEmail,
    hasEmailDraft: (doctype, name) => Boolean(writer.drafts[name]),
    emailDraftPreview: (doctype, name) =>
      writer.drafts[name]
        ? `${writer.drafts[name].replace(/<[^>]+>/g, '')}...`
        : '',
  }
})
vi.mock('@/composables/recordEmail', () => ({
  openRecordEmail: writer.openRecordEmail,
  onRecordEmailSent: (doctype, name, callback) =>
    writer.sentCallbacks.push({ doctype, name, callback }),
}))

vi.mock('@framework/ui/telemetry', () => ({
  useTelemetry: () => ({ capture: vi.fn() }),
}))
vi.mock('@/utils', () => ({ isContentEmpty: (html) => !html }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    getUser: () => ({
      name: 'jane@example.com',
      email: 'jane@example.com',
      full_name: 'Jane',
    }),
  }),
}))

// Draft state only; the real editor needs tiptap and a session
vi.mock('@/components/CommentBox.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      setup(_, { expose }) {
        expose({ editor: { commands: { focus: () => {} } } })
        return () => h('div', { 'data-editor': '' })
      },
    }),
  }
})

// frappe-ui's Tooltip is not mocked; this names each tooltip and its key
vi.mock('@/components/ShortcutTooltip.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      props: { label: String, combo: String, disabled: Boolean },
      setup:
        (props, { slots }) =>
        () =>
          h(
            'span',
            {
              'data-tooltip': props.disabled
                ? undefined
                : `${props.label} ${props.combo}`,
            },
            slots.default?.(),
          ),
    }),
  }
})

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

let root, app, composer, sent

async function mountComposer({
  canEmail = true,
  canComment = true,
  emailShortcut,
  fullWidth = false,
  shown = true,
} = {}) {
  root = document.createElement('div')
  document.body.appendChild(root)
  const instance = ref(null)
  sent = vi.fn()
  app = createApp({
    setup: () => () =>
      h(RecordComposer, {
        ref: instance,
        doc: { name: 'TODO-0001' },
        doctype: 'ToDo',
        title: 'Call Ada',
        canEmail,
        canComment,
        emailShortcut,
        fullWidth,
        shown,
        onSent: sent,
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
const emailPill = () => root.querySelector('[data-email-pill]')
const commentWindow = () => root.querySelector('[data-composer-window]')
const buttons = () => [...root.querySelectorAll('button')]
const click = (label) =>
  buttons()
    .find((b) => b.textContent === label)
    .click()

function emailOpens({ floating = false } = {}) {
  Object.assign(writer.state, {
    doctype: 'ToDo',
    name: 'TODO-0001',
    open: true,
    floating,
  })
  return nextTick()
}

describe('RecordComposer', () => {
  beforeEach(() => {
    Object.assign(writer.state, { open: false, floating: false })
    writer.drafts = {}
    writer.sentCallbacks = []
    writer.closeEmail.mockReset()
    writer.openRecordEmail.mockReset()
  })

  afterEach(() => {
    app.unmount()
    root.remove()
    localStorage.clear()
  })

  it("docks the record's email writer in the band, with the pill", async () => {
    await mountComposer()
    expect(root.querySelector('[data-email-dock]').dataset.emailDock).toBe(
      'ToDo:TODO-0001',
    )
    expect(pill().textContent).toContain('Reply to Call Ada')
    expect(buttons().map((b) => b.textContent.trim())).toContain('Comment')
    await emailOpens()
    expect(emailPill().textContent).toContain('Comment')
  })

  it('hides the band off the feed tabs without dropping its layout', async () => {
    // display:none would read 0 height and the feed's inset would jump on the next feed tab
    await mountComposer({ shown: false })
    const band = root.querySelector('[data-record-composer]')
    expect(band.classList).toContain('invisible')
    expect(band.style.display).not.toBe('none')
  })

  it("keeps the feed's column, the pill on its icon line, unless full width", async () => {
    const column = () => root.querySelector('[data-record-composer] > div')
    await mountComposer()
    expect(column().className).toContain('max-w-3xl')
    expect(column().className).toContain('-ml-2.5')
    app.unmount()
    root.remove()
    await mountComposer({ fullWidth: true })
    expect(column().className).not.toContain('max-w-3xl')
    expect(column().className).not.toContain('-ml-2.5')
  })

  it('offers only a comment when the doctype takes no email', async () => {
    await mountComposer({ canEmail: false })
    expect(root.querySelector('[data-email-dock]')).toBeNull()
    expect(pill().textContent).toContain('Add a comment...')
    expect(buttons().map((b) => b.textContent.trim())).not.toContain('Comment')
  })

  it('leaves Comment out of both pills when the page takes no comments', async () => {
    await mountComposer({ canComment: false })
    expect(pill().textContent).toContain('Reply to Call Ada')
    expect(buttons().map((b) => b.textContent.trim())).not.toContain('Comment')
    await emailOpens()
    expect(emailPill().textContent).not.toContain('Comment')
  })

  it("keeps the record page's comment draft off a Comment-less pill", async () => {
    localStorage.setItem(
      'commentBoxContent-jane@example.com-ToDo-TODO-0001',
      '<p>Quote by Friday</p>',
    )
    await mountComposer({ canComment: false })
    expect(pill().textContent).toContain('Reply to Call Ada')
    expect(pill().textContent).not.toContain('Quote by Friday')
    expect(buttons().map((b) => b.textContent.trim())).not.toContain(
      'Open comment draft',
    )
    expect(
      localStorage.getItem('commentBoxContent-jane@example.com-ToDo-TODO-0001'),
    ).toBe('<p>Quote by Friday</p>')
  })

  it('names the E and M keys in the pill tooltips', async () => {
    const tooltips = () =>
      [...root.querySelectorAll('[data-tooltip]')].map((t) => t.dataset.tooltip)
    await mountComposer()
    expect(tooltips()).toEqual(['Reply E', 'Comment M'])
    app.unmount()
    root.remove()
    await mountComposer({ canEmail: false })
    expect(tooltips()).toEqual(['Add a comment M'])
  })

  it("names the page's own reply key, R in the Inbox", async () => {
    await mountComposer({
      canComment: false,
      emailShortcut: { key: 'r', scope: 'inbox' },
    })
    expect(
      [...root.querySelectorAll('[data-tooltip]')].map(
        (t) => t.dataset.tooltip,
      ),
    ).toEqual(['Reply R'])
  })

  it('opens the record email writer from the pill and with a recipient', async () => {
    await mountComposer()
    pill().querySelector('button').click()
    expect(writer.openRecordEmail).toHaveBeenCalledWith(
      'ToDo',
      { name: 'TODO-0001' },
      undefined,
    )
    composer.open('email', 'ada@example.com')
    expect(writer.openRecordEmail).toHaveBeenLastCalledWith(
      'ToDo',
      { name: 'TODO-0001' },
      'ada@example.com',
    )
  })

  it('hides the pill while the email writer docks, not while it floats', async () => {
    await mountComposer()
    await emailOpens()
    expect(pill()).toBeNull()

    writer.state.floating = true
    await nextTick()
    expect(pill()).not.toBeNull()
  })

  it('keeps the pill while another record holds the writer', async () => {
    await mountComposer()
    Object.assign(writer.state, { doctype: 'ToDo', name: 'TODO-0002' })
    writer.state.open = true
    await nextTick()
    expect(pill()).not.toBeNull()
  })

  it('opens the comment writer in place of the docked email writer', async () => {
    await mountComposer()
    await emailOpens()
    composer.open('comment')
    await nextTick()

    expect(writer.closeEmail).toHaveBeenCalled()
    expect(commentWindow().classList).not.toContain('hidden')
    expect(commentWindow().textContent).toContain('Comment · Call Ada')
  })

  it('leaves a floating email writer open for a comment', async () => {
    await mountComposer()
    await emailOpens({ floating: true })
    composer.open('comment')
    expect(writer.closeEmail).not.toHaveBeenCalled()
  })

  it('collapses the docked comment writer for an email; its draft stays', async () => {
    localStorage.setItem(
      'commentBoxContent-jane@example.com-ToDo-TODO-0001',
      '<p>Quote by Friday</p>',
    )
    await mountComposer()
    composer.open('comment')
    await nextTick()
    composer.open('email')
    await nextTick()

    expect(commentWindow().classList).toContain('hidden')
    expect(pill().textContent).toContain('Quote by Friday...')
  })

  it('shows a waiting email draft on the pill and reopens it', async () => {
    writer.drafts['TODO-0001'] = '<p>Hi Ada</p>'
    await mountComposer()
    expect(pill().textContent).toContain('Hi Ada...')
    click('Open email draft')
    expect(writer.openRecordEmail).toHaveBeenCalled()
  })

  it('puts the email draft ahead of a comment draft, as before', async () => {
    writer.drafts['TODO-0001'] = '<p>Hi Ada</p>'
    localStorage.setItem(
      'commentBoxContent-jane@example.com-ToDo-TODO-0001',
      '<p>Quote by Friday</p>',
    )
    await mountComposer()
    expect(pill().textContent).toContain('Hi Ada...')
    // with the email open elsewhere, the comment draft waits on the pill
    await emailOpens({ floating: true })
    expect(pill().textContent).toContain('Quote by Friday...')
  })

  it('shows a waiting comment draft on the pill and reopens it', async () => {
    localStorage.setItem(
      'commentBoxContent-jane@example.com-ToDo-TODO-0001',
      '<p>Quote by Friday</p>',
    )
    await mountComposer()
    click('Open comment draft')
    await nextTick()

    expect(commentWindow().textContent).toContain('Comment · Call Ada')
    click('Minimize')
    await nextTick()
    expect(commentWindow().classList).toContain('hidden')
    expect(pill().textContent).toContain('Quote by Friday...')
  })

  it('names a comment draft that holds only an image', async () => {
    localStorage.setItem(
      'commentBoxContent-jane@example.com-ToDo-TODO-0001',
      '<p><img src="/files/quote.png"></p>',
    )
    await mountComposer()
    expect(pill().textContent).toContain('Open comment draft')
  })

  it('keeps the pill while the comment writer floats', async () => {
    await mountComposer()
    composer.open('comment')
    await nextTick()
    click('Pop out')
    await nextTick()

    expect(commentWindow().dataset.window).toBe('floating')
    expect(pill()).not.toBeNull()
    click('Dock')
    await nextTick()
    expect(pill()).toBeNull()
  })

  it("puts Comment in the docked email writer's pill", async () => {
    await mountComposer()
    await emailOpens()
    const button = [...emailPill().querySelectorAll('button')].find(
      (b) => b.textContent.trim() === 'Comment',
    )
    button.click()
    await nextTick()

    expect(writer.closeEmail).toHaveBeenCalled()
    expect(commentWindow().classList).not.toContain('hidden')
  })

  it('collapses the docked comment writer when the email writer docks', async () => {
    await mountComposer()
    await emailOpens({ floating: true })
    composer.open('comment')
    await nextTick()
    expect(commentWindow().classList).not.toContain('hidden')

    writer.state.floating = false
    await nextTick()
    expect(commentWindow().classList).toContain('hidden')
  })

  it('closes the docked email writer when the comment writer docks', async () => {
    await mountComposer()
    composer.open('comment')
    await nextTick()
    click('Pop out')
    await nextTick()
    await emailOpens()
    expect(writer.closeEmail).not.toHaveBeenCalled()

    click('Dock')
    await nextTick()
    expect(writer.closeEmail).toHaveBeenCalled()
  })

  it("tells the page when the record's email is sent", async () => {
    await mountComposer()
    const [listener] = writer.sentCallbacks
    expect(listener).toMatchObject({ doctype: 'ToDo', name: 'TODO-0001' })
    listener.callback()
    expect(sent).toHaveBeenCalled()
  })
})
