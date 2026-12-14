// A note card in the Notes tab pins or unpins from its ⋯ menu; a note_pin row says who did it.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

const { call, toastError } = vi.hoisted(() => ({
  call: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('frappe-ui', async () => {
  const { defineComponent, h } = await import('vue')
  const passThrough = defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('div', slots.default?.({ close: () => {} })),
  })
  return {
    call,
    toast: { error: toastError },
    ContextMenu: passThrough,
    Tooltip: defineComponent({
      props: ['text'],
      setup:
        (props, { slots }) =>
        () =>
          h('div', { 'data-tooltip': props.text }, slots.default?.()),
    }),
    Button: defineComponent({
      setup:
        (_, { attrs }) =>
        () =>
          h('button', attrs),
    }),
  }
})
// the menu's items as buttons, to click
vi.mock('@/components/DropdownSheet.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      props: ['options'],
      setup: (props) => () =>
        h(
          'div',
          props.options.flatMap((group) =>
            group.options.map((option) =>
              h(
                'button',
                { 'data-menu-item': '', onClick: () => option.onClick() },
                option.label,
              ),
            ),
          ),
        ),
    }),
  }
})
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ getUser: () => ({ full_name: 'Lena Park' }) }),
}))
vi.mock('@/utils', () => ({
  sanitizeHTML: (html) => html,
  timeAgo: () => '2 hours ago',
}))
vi.mock('@/utils/recordDialogOpen', () => ({ openRecordDialog: vi.fn() }))
vi.mock('@/composables/phone', async () => {
  const { ref } = await import('vue')
  return { isPhone: ref(false) }
})
vi.mock('@/components/Activities/TimelineTimestamp.vue', () => ({
  default: { render: () => null },
}))
vi.mock('vue-router', () => ({ useRouter: () => ({}) }))

import NoteRow from '@/components/GenericRecord/timeline/NoteRow.vue'

let app

afterEach(() => {
  app?.unmount()
  app = undefined
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

async function render(props) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const changed = vi.fn()
  app = createApp({
    render: () => h(NoteRow, { ...props, onChanged: changed }),
  })
  app.config.globalProperties.__ = globalThis.__
  app.mount(host)
  await nextTick()
  return { host, changed }
}

const noteRow = (data) => ({
  type: 'note',
  key: 'note:n1',
  timestamp: '2026-12-14 10:00:00',
  author: { fullname: 'Admin' },
  data: {
    name: 'n1',
    title: 'Pricing call',
    content: '<p>Wants 20 seats</p>',
    ...data,
  },
})

const menuItem = (host) => host.querySelector('[data-menu-item]')

describe('NoteRow pin', () => {
  it('pins an unpinned note from its menu, then reloads the timeline', async () => {
    call.mockResolvedValue(null)
    const { host, changed } = await render({
      activity: noteRow({ pinned: 0 }),
      tab: 'notes',
    })
    expect(menuItem(host).textContent).toBe('Pin')
    expect(host.querySelector('[data-tooltip]')).toBeNull()

    menuItem(host).click()
    await nextTick()
    await nextTick()
    expect(call).toHaveBeenCalledWith('crm.fcrm.doctype.fcrm_note.fcrm_note.set_pinned', {
      name: 'n1',
      pinned: true,
    })
    expect(changed).toHaveBeenCalled()
  })

  it('shows who pinned a pinned note, and offers Unpin', async () => {
    call.mockResolvedValue(null)
    const pinned = {
      pinned: 1,
      pinned_by: 'lena@example.com',
      pinned_on: '2026-12-14 08:00:00',
    }
    const { host } = await render({ activity: noteRow(pinned), tab: 'notes' })
    expect(host.querySelector('[data-tooltip]').dataset.tooltip).toBe(
      'Pinned by Lena Park · 2 hours ago',
    )
    expect(menuItem(host).textContent).toBe('Unpin')
    menuItem(host).click()
    expect(call).toHaveBeenCalledWith('crm.fcrm.doctype.fcrm_note.fcrm_note.set_pinned', {
      name: 'n1',
      pinned: false,
    })
  })

  it('shows the error and keeps the timeline when the pin fails', async () => {
    call.mockRejectedValue({ messages: ['Not permitted'] })
    const { host, changed } = await render({
      activity: noteRow({ pinned: 0 }),
      tab: 'notes',
    })
    menuItem(host).click()
    await new Promise((resolve) => setTimeout(resolve))
    expect(toastError).toHaveBeenCalledWith('Not permitted')
    expect(changed).not.toHaveBeenCalled()
  })

  it('draws a note_pin row as one line: pinned or unpinned the note', async () => {
    const pinRow = (pinned) => ({
      type: 'note_pin',
      key: 'note_pin:v1',
      timestamp: '2026-12-14 10:00:00',
      author: { fullname: 'Lena Park' },
      data: { name: 'n1', title: 'Pricing call', pinned },
    })
    let { host } = await render({ activity: pinRow(true) })
    expect(host.textContent).toContain('pinned the note')
    expect(host.textContent).toContain('Pricing call')
    expect(menuItem(host)).toBeNull()
    app.unmount()
    ;({ host } = await render({ activity: pinRow(false) }))
    expect(host.textContent).toContain('unpinned the note')
  })
})
