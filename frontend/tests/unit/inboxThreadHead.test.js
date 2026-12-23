// The head of a thread in the Inbox pane (components/Inbox/InboxThreadHead.vue)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, reactive } from 'vue'

const phone = vi.hoisted(() => ({ isPhone: { value: false, __v_isRef: true } }))
vi.mock('@/composables/phone', () => phone)
vi.mock('@/composables/useLongPress', () => ({ useLongPress: () => {} }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ getUserLabel: () => 'Sales Desk' }),
}))
vi.mock('@/components/ContextMenu/ActionContextMenu.vue', () => ({
  default: defineComponent({
    props: { groups: Array },
    setup:
      (props, { slots }) =>
      () => [h('ul', labels(props.groups)), slots.default()],
  }),
}))
vi.mock('@/components/DropdownSheet.vue', () => ({
  default: defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        slots.default(),
  }),
}))
vi.mock('@/components/ContextMenu/actionMenu', () => ({
  menuOptions: (groups) => groups,
}))
const labels = (groups) =>
  groups.flatMap((group) => group.items.map((item) => h('li', item.label)))

const { default: InboxThreadHead } = await import(
  '@/components/Inbox/InboxThreadHead.vue'
)

const email = (key, sentOrReceived) => ({
  key,
  timestamp: '2026-12-02 10:00:00',
  data: { sender: 'Ana <ana@example.com>', sentOrReceived },
})

let app, root, props, events
function mount(options) {
  events = []
  props = reactive({
    subject: 'Pricing',
    emails: [email('a', 'Sent'), email('b', 'Received')],
    user: 'me@example.com',
    canReply: true,
    onToggle: () => {
      events.push('toggle')
      props.open = !props.open
    },
    onExpandAll: () => events.push('expandAll'),
    onCollapseAll: () => events.push('collapseAll'),
    ...options,
  })
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(
    defineComponent({ setup: () => () => h(InboxThreadHead, props) }),
  )
  app.config.globalProperties.__ = globalThis.__
  app.mount(root)
}
const menu = () => [...root.querySelectorAll('li')].map((li) => li.textContent)
const press = (key) =>
  root
    .querySelector('h3 [role="button"]')
    .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))

beforeEach(() => (phone.isPhone.value = false))
afterEach(() => {
  app?.unmount()
  root?.remove()
})

describe('InboxThreadHead', () => {
  it.each(['Enter', ' '])(
    'opens and closes with the key "%s", the focus on its title',
    async (key) => {
      mount({ open: false })
      const getButton = () => root.querySelector('h3 [role="button"]')
      getButton().focus()
      // the tooltip draws its trigger anew on the first focus
      await nextTick()
      const button = getButton()
      for (const isOpen of [true, false]) {
        press(key)
        await nextTick()
        expect(button.getAttribute('aria-expanded')).toBe(String(isOpen))
        expect(document.activeElement).toBe(button)
      }
      expect(events).toEqual(['toggle', 'toggle'])
    },
  )

  it('says "Needs reply" only when the latest email came in', () => {
    mount({ open: false })
    expect(root.textContent).toContain('Needs reply')
    app.unmount()
    mount({ emails: [email('a', 'Received'), email('b', 'Sent')] })
    expect(root.textContent).not.toContain('Needs reply')
    app.unmount()
    mount({ emails: [email('a'), email('b')] })
    expect(root.textContent).not.toContain('Needs reply')
  })

  it('says no "Needs reply" where no reply can be sent', () => {
    mount({ canReply: false })
    expect(root.textContent).not.toContain('Needs reply')
  })

  it.each([false, true])(
    'draws the same line open and closed, "Needs reply" in it (phone: %s)',
    async (isPhone) => {
      phone.isPhone.value = isPhone
      mount({ open: false })
      const title = root.querySelector('h3')
      const line = title.parentElement
      const parts = [...line.children]
      expect(line.textContent).toContain('Needs reply')
      props.open = true
      await nextTick()
      expect(root.querySelector('h3')).toBe(title)
      expect([...line.children]).toEqual(parts)
      expect(root.textContent.match(/Needs reply/g)).toHaveLength(1)
    },
  )

  it('offers what changes something', () => {
    mount({ open: false })
    expect(menu()).toEqual(['Open thread', 'Copy subject'])
    app.unmount()
    mount({ open: true, collapsed: true })
    expect(menu()).toEqual(['Expand all', 'Close thread', 'Copy subject'])
    root.querySelector('[aria-label="Expand all"]').click()
    app.unmount()
    mount({ open: true, allOpen: true })
    expect(menu()).toEqual(['Collapse all', 'Close thread', 'Copy subject'])
    root.querySelector('[aria-label="Collapse all"]').click()
    expect(events).toEqual(['collapseAll'])
  })
})
