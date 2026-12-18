import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, createCommentVNode, h, ref } from 'vue'

// Like frappe-ui's SidebarCard in a dev build: its template opens with a
// comment, so it renders as a fragment and its `$el` is a text anchor.
vi.mock('frappe-ui', () => ({
  Popover: { render: () => null },
  SidebarCard: {
    props: ['theme', 'title', 'description', 'dismissible', 'action'],
    emits: ['dismiss'],
    render() {
      return [
        createCommentVNode(' card '),
        h('div', { 'data-slot': 'sidebar-card' }, [
          h('div', [h('p', { 'data-slot': 'title' }, this.title)]),
        ]),
      ]
    },
  },
}))

const notices = ref([])
vi.mock('@/composables/sidebarNotices', () => ({
  useSidebarNotices: () => ({ notices }),
}))

const observed = []
globalThis.ResizeObserver = class {
  observe(element) {
    observed.push(element)
  }
  unobserve() {}
  disconnect() {}
}

import SidebarNoticeStack from '@/components/Layouts/SidebarNoticeStack.vue'

describe('SidebarNoticeStack', () => {
  let app
  let host

  afterEach(() => {
    app?.unmount()
    host?.remove()
    observed.length = 0
  })

  function mount() {
    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp({ render: () => h(SidebarNoticeStack) })
    app.mount(host)
  }

  it('measures each card element when the card renders as a fragment', () => {
    notices.value = [
      { key: 'trial', theme: 'gray', title: 'Trial' },
      { key: 'signup', theme: 'blue', title: 'Sign up' },
    ]

    mount()

    expect(host.querySelectorAll('[data-slot=sidebar-card]')).toHaveLength(2)
    expect(observed.map((element) => element.dataset.notice)).toEqual([
      'signup',
      'trial',
    ])
    expect(observed.every((element) => element.dataset.slot)).toBe(true)
  })
})
