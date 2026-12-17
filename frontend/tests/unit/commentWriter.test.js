import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref } from 'vue'

const { call, toast, capture } = vi.hoisted(() => ({
  call: vi.fn(),
  toast: { promise: vi.fn(), error: vi.fn(), success: vi.fn() },
  capture: vi.fn(),
}))

vi.mock('frappe-ui', () => ({ call, toast }))
vi.mock('@framework/ui/telemetry', () => ({
  useTelemetry: () => ({ capture }),
}))
vi.mock('@/utils', () => ({ isContentEmpty: (html) => !html }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ getUser: () => ({ email: 'jane@example.com' }) }),
}))

// Draft state only; the real editor needs tiptap and a session
vi.mock('@/components/CommentBox.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      props: { submitButtonProps: Object, discardButtonProps: Object },
      setup(props, { expose }) {
        expose({ editor: { commands: { focus: () => {} } } })
        return () =>
          h('div', [
            h(
              'button',
              { onClick: props.discardButtonProps.onClick },
              'Discard',
            ),
            h(
              'button',
              { onClick: props.submitButtonProps.onClick },
              'Comment',
            ),
          ])
      },
    }),
  }
})

const { default: CommentWriter } = await import(
  '@/components/CommentWriter.vue'
)

const DRAFT = 'commentBoxContent-jane@example.com-ToDo-TODO-0001'
const FILES = 'commentAttachments-jane@example.com-ToDo-TODO-0001'
const quote = { name: 'F-1', file_name: 'quote.pdf', file_url: '/f/quote.pdf' }

let root, app, writer, sent

function mountWriter() {
  root = document.createElement('div')
  document.body.appendChild(root)
  const instance = ref(null)
  sent = vi.fn()
  app = createApp(
    defineComponent({
      setup: () => () =>
        h(CommentWriter, {
          ref: instance,
          modelValue: { name: 'TODO-0001' },
          doctype: 'ToDo',
          onSent: sent,
        }),
    }),
  )
  app.config.globalProperties.__ = (text) => text
  app.config.warnHandler = () => {}
  app.mount(root)
  writer = instance.value
  return nextTick()
}

const click = (label) =>
  [...root.querySelectorAll('button')]
    .find((button) => button.textContent === label)
    .click()

describe('CommentWriter', () => {
  beforeEach(() => {
    call.mockReset().mockResolvedValue({ name: 'C-1' })
    capture.mockReset()
    localStorage.setItem(DRAFT, '<p>@Ada, quote by Friday?</p>')
    localStorage.setItem(FILES, JSON.stringify([quote]))
  })

  afterEach(() => {
    app.unmount()
    root.remove()
    localStorage.clear()
  })

  it('sends the comment with its files and clears the draft', async () => {
    await mountWriter()
    writer.open()
    click('Comment')
    await vi.waitFor(() => expect(sent).toHaveBeenCalled())

    expect(call).toHaveBeenCalledWith('crm.api.activity.add_comment', {
      reference_doctype: 'ToDo',
      reference_name: 'TODO-0001',
      content: '<p>@Ada, quote by Friday?</p>',
      attachments: ['F-1'],
    })
    expect(capture).toHaveBeenCalledWith('comment_attachments_added')
    expect(writer.hasDraft).toBe(false)
    expect(writer.show).toBe(false)
  })

  it('keeps the draft when the comment fails', async () => {
    call.mockRejectedValue(new Error('offline'))
    await mountWriter()
    click('Comment')
    await vi.waitFor(() => expect(call).toHaveBeenCalled())
    await nextTick()

    expect(sent).not.toHaveBeenCalled()
    expect(writer.hasDraft).toBe(true)
  })

  it('deletes the files of a discarded draft', async () => {
    await mountWriter()
    expect(writer.draftText).toBe('@Ada, quote by Friday?')
    click('Discard')
    await vi.waitFor(() => expect(writer.hasDraft).toBe(false))

    expect(call).toHaveBeenCalledWith('frappe.client.delete', {
      doctype: 'File',
      name: 'F-1',
    })
    expect(JSON.parse(localStorage.getItem(FILES))).toEqual([])
  })
})
