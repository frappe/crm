// A right-click on a timeline row opens its actions at the cursor; the browser keeps its own menu where that fits better.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

const { phone, openEmail } = vi.hoisted(() => ({
  phone: {},
  openEmail: vi.fn(),
}))
vi.mock('@/composables/phone', async () => {
  const { ref } = await import('vue')
  const isPhone = ref(false)
  phone.ref = isPhone
  return { isPhone, useBackClose: vi.fn() }
})
vi.mock('@framework/ui/components/Composer', () => ({
  openEmail,
  replyDraft: (email, user, all) => ({ all }),
}))
vi.mock('@framework/ui/components/ActivityTimeline', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    EmailItem: defineComponent({
      setup: () => () =>
        h('div', [
          h('p', { 'data-text': '' }, 'Thanks for the call'),
          h('a', { href: 'https://example.com', 'data-link': '' }, 'link'),
        ]),
    }),
  }
})

import RecordEmailItem from '@/components/GenericRecord/timeline/RecordEmailItem.vue'

let app

afterEach(() => {
  app?.unmount()
  app = undefined
  phone.ref.value = false
  document.body.innerHTML = ''
  window.getSelection()?.removeAllRanges()
  vi.clearAllMocks()
})

async function settle() {
  for (let i = 0; i < 5; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 0))
}

const followUp = vi.fn()
const email = {
  type: 'email',
  key: 'e1',
  timestamp: '2026-12-07 10:00:00',
  data: { name: 'e1', subject: 'Pricing', deliveryStatus: 'Received' },
}

async function render(props = {}) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () =>
      h(RecordEmailItem, {
        email,
        doctype: 'CRM Lead',
        name: 'CRM-LEAD-1',
        user: 'admin@example.com',
        menu: [
          {
            label: 'Follow up in',
            items: [{ label: 'Tomorrow', onClick: followUp }],
          },
        ],
        ...props,
      }),
  })
  app.config.globalProperties.__ = globalThis.__
  app.mount(host)
  await nextTick()
  return host
}

async function rightClick(element) {
  element.dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true, button: 2 }),
  )
  const event = new MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    clientX: 10,
    clientY: 10,
  })
  element.dispatchEvent(event)
  await settle()
  return event
}

function menuItem(label) {
  return [...document.querySelectorAll("[role='menuitem']")].find(
    (item) => item.textContent?.trim() === label,
  )
}

describe('a right-click on an email row', () => {
  it('opens Reply, Reply all, Forward and the row menu at the cursor', async () => {
    const host = await render()
    const event = await rightClick(host.querySelector('[data-text]'))
    expect(event.defaultPrevented).toBe(true)
    expect(menuItem('Reply')).toBeTruthy()
    expect(menuItem('Forward')).toBeTruthy()
    expect(document.body.textContent).toContain('Follow up in')
    menuItem('Reply all').click()
    await settle()
    expect(openEmail).toHaveBeenCalledWith('CRM Lead', 'CRM-LEAD-1', {
      all: true,
    })
  })

  it('lets the card grow to the full width of the row', async () => {
    const host = await render()
    const trigger =
      host.querySelector('[data-text]').parentElement.parentElement
        .parentElement
    expect(trigger.classList).toContain('grow')
  })

  it('runs a row menu item', async () => {
    const host = await render()
    await rightClick(host.querySelector('[data-text]'))
    menuItem('Tomorrow').click()
    await settle()
    expect(followUp).toHaveBeenCalledOnce()
  })

  it("keeps the browser's menu on a link and inside selected text", async () => {
    const host = await render()
    let event = await rightClick(host.querySelector('[data-link]'))
    expect(event.defaultPrevented).toBe(false)
    const text = host.querySelector('[data-text]')
    window.getSelection().selectAllChildren(text)
    event = await rightClick(text)
    expect(event.defaultPrevented).toBe(false)
  })

  it("keeps the browser's menu with nothing to show, and on a phone", async () => {
    let host = await render({
      email: { ...email, pending: true },
      menu: [],
    })
    let event = await rightClick(host.querySelector('[data-text]'))
    expect(event.defaultPrevented).toBe(false)
    app.unmount()
    phone.ref.value = true
    host = await render()
    event = await rightClick(host.querySelector('[data-text]'))
    expect(event.defaultPrevented).toBe(false)
    expect(menuItem('Reply')).toBeUndefined()
  })
})
