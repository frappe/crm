import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref } from 'vue'

const { openRecordEmail, sentCallbacks } = vi.hoisted(() => ({
  openRecordEmail: vi.fn(),
  sentCallbacks: [],
}))

vi.mock('frappe-ui', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    call: vi.fn(),
    toast: { promise: vi.fn() },
    BottomSheet: defineComponent({
      props: { open: Boolean, title: String },
      setup:
        (props, { slots }) =>
        () =>
          props.open
            ? h('div', { 'data-sheet': props.title }, slots.default?.())
            : null,
    }),
  }
})
vi.mock('@/composables/phone', () => ({ useBackClose: vi.fn() }))
vi.mock('@/composables/recordEmail', () => ({
  openRecordEmail,
  onRecordEmailSent: (doctype, name, callback) =>
    sentCallbacks.push({ doctype, name, callback }),
}))
vi.mock('@framework/ui/telemetry', () => ({
  useTelemetry: () => ({ capture: vi.fn() }),
}))
vi.mock('@/utils', () => ({ isContentEmpty: (html) => !html }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ getUser: () => ({ email: 'jane@example.com' }) }),
}))
vi.mock('@/components/CommentBox.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      props: { compact: Boolean },
      setup(props, { expose }) {
        expose({ editor: { commands: { focus: () => {} } } })
        return () =>
          h('div', { 'data-editor': props.compact ? 'compact' : 'full' })
      },
    }),
  }
})

const { default: ComposerSheetPhone } = await import(
  '@/components/GenericRecord/phone/ComposerSheetPhone.vue'
)

let app, root, sheet, sent
const doc = { name: 'Ada' }

beforeEach(() => {
  openRecordEmail.mockReset()
  sentCallbacks.length = 0
  root = document.createElement('div')
  const instance = ref(null)
  sent = vi.fn()
  app = createApp(
    defineComponent({
      setup: () => () =>
        h(ComposerSheetPhone, {
          ref: instance,
          doctype: 'Contact',
          doc,
          onSent: sent,
        }),
    }),
  )
  app.config.globalProperties.__ = (text) => text
  app.config.warnHandler = () => {}
  app.mount(root)
  sheet = instance.value
})

afterEach(() => app.unmount())

describe('ComposerSheetPhone', () => {
  it('opens the record email writer, a sheet of its own, with the recipient', () => {
    sheet.open('email', 'ada@example.com')
    expect(openRecordEmail).toHaveBeenCalledWith(
      'Contact',
      doc,
      'ada@example.com',
    )
    expect(root.querySelector('[data-sheet]')).toBeNull()
  })

  it("opens CRM's comment writer in the sheet, in its full layout", async () => {
    sheet.open('comment')
    await nextTick()
    await nextTick()
    expect(root.querySelector('[data-sheet]').dataset.sheet).toBe('Comment')
    expect(root.querySelector('[data-editor]').dataset.editor).toBe('full')
  })

  // the writer's own test covers what a dock changes: no Open record, the sheet stays on Back
  it("mounts the record's email dock, so the writer knows the page is open", () => {
    const dock = root.querySelector('[data-email-dock]')
    expect(dock.getAttribute('doctype')).toBe('Contact')
    expect(dock.getAttribute('name')).toBe('Ada')
  })

  it("tells the page when the record's email is sent", () => {
    expect(sentCallbacks[0]).toMatchObject({ doctype: 'Contact', name: 'Ada' })
    sentCallbacks[0].callback()
    expect(sent).toHaveBeenCalled()
  })
})
