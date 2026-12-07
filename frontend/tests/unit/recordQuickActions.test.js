import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick } from 'vue'

vi.mock('frappe-ui', async () => {
  const { defineComponent, h } = await import('vue')
  const passThrough = defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        h('div', slots.default?.()),
  })
  return {
    Dropdown: defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h('div', { 'data-more': '' }, slots.default?.()),
    }),
    Tooltip: passThrough,
    TooltipProvider: passThrough,
  }
})

import RecordQuickActions from '@/components/GenericRecord/RecordQuickActions.vue'

const Button = defineComponent({
  props: { label: String },
  setup: (props) => () => h('button', { 'data-action': props.label }),
})

const actions = [
  { key: 'comment', label: 'Comment', icon: 'lucide-message-square' },
  {
    key: 'task',
    label: 'New task',
    icon: 'lucide-square-check',
    menuOnly: true,
  },
]

let app

afterEach(() => {
  app?.unmount()
  document.body.innerHTML = ''
})

async function render(vertical) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () => h(RecordQuickActions, { actions, vertical }),
  })
  app.component('Button', Button)
  app.config.globalProperties.__ = (text) => text
  app.mount(host)
  await nextTick()
  return host
}

describe('RecordQuickActions', () => {
  it('shows every action as an icon down the collapsed strip, with no ⋯', async () => {
    const host = await render(true)
    expect(host.querySelector('[data-action="New task"]')).not.toBeNull()
    expect(host.querySelector('[data-more]')).toBeNull()
  })

  it('keeps a menu-only action in ⋯ in the row', async () => {
    const host = await render(false)
    expect(host.querySelector('[data-more]')).not.toBeNull()
  })
})
