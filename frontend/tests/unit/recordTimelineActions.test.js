// The record timeline's email and comment rows show their actions only where they apply.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

const { openEmail, replyDraft, call } = vi.hoisted(() => ({
  openEmail: vi.fn(),
  replyDraft: vi.fn(() => ({ to: ['lena@example.com'] })),
  call: vi.fn(),
}))

vi.mock('frappe-ui', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    call,
    toast: { error: vi.fn() },
    // the right-click menu: tests/unit/recordTimelineContextMenu.test.js
    ContextMenu: defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          slots.default?.({ close: () => {} }),
    }),
    Button: defineComponent({
      setup:
        (_, { attrs }) =>
        () =>
          h('button', attrs),
    }),
  }
})

// the rows' own body is the framework's: only their actions are CRM's here
vi.mock('@framework/ui/components/ActivityTimeline', async () => {
  const { defineComponent, h } = await import('vue')
  const item = defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('div', slots.actions?.()),
  })
  return { EmailItem: item, CommentItem: item }
})
vi.mock('@framework/ui/components/Composer', () => ({
  openEmail,
  replyDraft,
  hasEmailDraft: vi.fn(),
}))
vi.mock('@/components/DropdownSheet.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h('div', slots.default?.()),
    }),
  }
})
vi.mock('@/utils/dialogs', () => ({ createDialog: vi.fn() }))

import RecordCommentItem from '@/components/GenericRecord/timeline/RecordCommentItem.vue'
import RecordEmailItem from '@/components/GenericRecord/timeline/RecordEmailItem.vue'

let app

afterEach(() => {
  app?.unmount()
  app = undefined
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

async function render(component, props) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({ render: () => h(component, props) })
  app.config.globalProperties.__ = globalThis.__
  app.mount(host)
  await nextTick()
  return host
}

const lena = {
  type: 'email',
  key: 'e1',
  timestamp: '2026-12-07 10:00:00',
  author: { fullname: 'Lena', email: 'lena@example.com' },
  data: {
    name: 'e1',
    subject: 'Pricing',
    sender: 'lena@example.com',
    to: 'admin@example.com',
    cc: 'sam@example.com',
    content: '<p>Hi</p>',
    deliveryStatus: 'Received',
  },
}
const record = {
  doctype: 'CRM Lead',
  name: 'CRM-LEAD-1',
  user: 'admin@example.com',
}

describe('RecordEmailItem (CRM copy)', () => {
  it("Reply all opens the record's writer with a reply-all draft", async () => {
    const host = await render(RecordEmailItem, { email: lena, ...record })
    host.querySelector('[data-email-reply-all]').click()
    expect(replyDraft).toHaveBeenCalledWith(lena, 'admin@example.com', true)
    expect(openEmail).toHaveBeenCalledWith('CRM Lead', 'CRM-LEAD-1', {
      to: ['lena@example.com'],
    })
  })

  it('has no reply on a scheduled or a pending email', async () => {
    const scheduled = {
      ...lena,
      data: { ...lena.data, deliveryStatus: 'Scheduled' },
    }
    let host = await render(RecordEmailItem, { email: scheduled, ...record })
    expect(host.querySelector('[data-email-reply]')).toBeNull()
    app.unmount()
    host = await render(RecordEmailItem, {
      email: { ...lena, pending: true },
      ...record,
    })
    expect(host.querySelector('[data-email-reply]')).toBeNull()
  })
})

const note = {
  type: 'comment',
  key: 'c1',
  timestamp: '2026-12-07 10:00:00',
  author: { fullname: 'Admin', email: 'admin@example.com' },
  data: { name: 'c1', content: '<p>Note</p>' },
}

describe('RecordCommentItem (CRM copy)', () => {
  it('shows the ⋯ menu to the author only', async () => {
    let host = await render(RecordCommentItem, {
      comment: note,
      user: 'admin@example.com',
    })
    expect(host.querySelector('[data-comment-actions]')).not.toBeNull()
    app.unmount()
    host = await render(RecordCommentItem, {
      comment: note,
      user: 'lena@example.com',
    })
    expect(host.querySelector('[data-comment-actions]')).toBeNull()
  })
})
