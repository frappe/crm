// CRM's copy of @framework/ui's ActionContextMenu: Shift and links keep the browser's menu, nested menus open only the innermost, items draw their keys and submenus.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

const { phone, pressTargets } = vi.hoisted(() => ({
  phone: {},
  pressTargets: [],
}))

vi.mock('@/composables/phone', async () => {
  const { ref } = await import('vue')
  phone.ref = ref(false)
  return { isPhone: phone.ref, useBackClose: vi.fn() }
})

vi.mock('@/composables/useLongPress', () => ({
  useLongPress: (target) => pressTargets.push(target),
}))

import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import {
  menuOptions,
  wantsNativeMenu,
} from '@/components/ContextMenu/actionMenu'

let app

afterEach(() => {
  phone.ref.value = false
  pressTargets.length = 0
  app?.unmount()
  app = undefined
  document.body.innerHTML = ''
})

async function settle() {
  for (let i = 0; i < 5; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 0))
}

const outerPick = vi.fn()
const innerPick = vi.fn()
const group = (label, onClick, extra = {}) => [
  { items: [{ label, onClick, ...extra }] },
]

// an outer menu over an area that holds an inner menu and a link
async function render({ innerGroups, outerProps = {} } = {}) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () =>
      h(
        ActionContextMenu,
        { groups: group('Outer item', outerPick), ...outerProps },
        () =>
          h('div', { 'data-outer': '' }, [
            h('span', { 'data-outer-space': '' }, 'space'),
            h('a', { href: '/deal/1', 'data-link': '' }, 'Deal'),
            h(
              ActionContextMenu,
              { groups: innerGroups ?? group('Inner item', innerPick) },
              () => h('p', { 'data-inner': '' }, 'inner'),
            ),
          ]),
      ),
  })
  app.config.globalProperties.__ = globalThis.__
  app.mount(host)
  await nextTick()
  return host
}

async function rightClick(element, init = {}) {
  const event = new MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    clientX: 10,
    clientY: 10,
    ...init,
  })
  element.dispatchEvent(event)
  await settle()
  return event
}

const shownItems = () =>
  [...document.querySelectorAll("[role='menuitem']")].map((item) =>
    item.textContent.trim(),
  )

describe('nested menus', () => {
  it('opens only the inner menu on a right-click inside it', async () => {
    const host = await render()
    const event = await rightClick(host.querySelector('[data-inner]'))
    expect(event.defaultPrevented).toBe(true)
    expect(shownItems()).toEqual(['Inner item'])
  })

  it('opens the outer menu on space only it covers', async () => {
    const host = await render()
    await rightClick(host.querySelector('[data-outer-space]'))
    expect(shownItems()).toEqual(['Outer item'])
  })

  it('gives the browser its menu, not the outer one, when the inner menu is empty', async () => {
    const host = await render({ innerGroups: [] })
    const event = await rightClick(host.querySelector('[data-inner]'))
    expect(event.defaultPrevented).toBe(false)
    expect(shownItems()).toEqual([])
  })
})

describe("the browser's menu", () => {
  it('shows with Shift held', async () => {
    const host = await render()
    const event = await rightClick(host.querySelector('[data-inner]'), {
      shiftKey: true,
    })
    expect(event.defaultPrevented).toBe(false)
    expect(shownItems()).toEqual([])
  })

  it('shows on a link, unless the menu owns its links', async () => {
    let host = await render()
    let event = await rightClick(host.querySelector('[data-link]'))
    expect(event.defaultPrevented).toBe(false)
    app.unmount()
    host = await render({ outerProps: { ownsLinks: true } })
    event = await rightClick(host.querySelector('[data-link]'))
    expect(event.defaultPrevented).toBe(true)
    expect(shownItems()).toEqual(['Outer item'])
  })

  it('stays on an input and with Shift even for a menu that owns its links', () => {
    const input = document.createElement('input')
    const link = document.createElement('a')
    link.href = '/x'
    const on = (target, init = {}) => {
      const event = new MouseEvent('contextmenu', init)
      Object.defineProperty(event, 'target', { value: target })
      return event
    }
    expect(wantsNativeMenu(on(input), false, true)).toBe(true)
    expect(wantsNativeMenu(on(link), false, true)).toBe(false)
    expect(wantsNativeMenu(on(link), false, false)).toBe(true)
    expect(wantsNativeMenu(on(link, { shiftKey: true }), false, true)).toBe(
      true,
    )
  })
})

describe('menu items', () => {
  it('draws a key hint at the row end, a check over it', async () => {
    const host = await render({
      innerGroups: [
        {
          items: [
            { label: 'New task', shortcut: 'T', onClick: innerPick },
            {
              label: 'Open',
              shortcut: 'T',
              checked: true,
              onClick: innerPick,
            },
          ],
        },
      ],
    })
    await rightClick(host.querySelector('[data-inner]'))
    const [task, open] = document.querySelectorAll("[role='menuitem']")
    expect(
      task.querySelector('[data-slot="keyboard-shortcut"]')?.textContent,
    ).toContain('T')
    expect(open.querySelector('[data-slot="keyboard-shortcut"]')).toBeNull()
    expect(open.querySelector('[aria-label="Selected"]')).toBeTruthy()
  })

  it('makes an item with items a submenu, and runs a picked item', async () => {
    const pick = vi.fn()
    const [options] = menuOptions([
      {
        items: [
          { label: 'Status', items: [{ label: 'Replied', onClick: pick }] },
        ],
      },
    ])
    const [status] = options.options
    expect(status.onClick).toBeUndefined()
    status.submenu[0].onClick()
    expect(pick).toHaveBeenCalledOnce()
  })

  it('leaves out empty groups', () => {
    expect(
      menuOptions([{ items: [] }, { label: 'Customize', items: [] }]),
    ).toEqual([])
  })
})

describe('on a phone', () => {
  it('long-presses only the card a menu wraps, not a card inside a menu around the whole timeline', async () => {
    phone.ref.value = true
    const host = document.createElement('div')
    document.body.appendChild(host)
    const card = () =>
      h('div', { class: 'timeline-card' }, [h('div', { 'data-header': '' })])
    app = createApp({
      render: () =>
        h(ActionContextMenu, { groups: group('Tab item', outerPick) }, () =>
          h('div', { class: 'timeline' }, [
            h(
              ActionContextMenu,
              { groups: group('Card item', innerPick) },
              card,
            ),
          ]),
        ),
    })
    app.config.globalProperties.__ = globalThis.__
    app.mount(host)
    await settle()
    const [outer, inner] = pressTargets.map((target) => target.value)
    expect(outer).toBeNull()
    expect(inner).toBe(host.querySelector('[data-header]'))
  })
})
