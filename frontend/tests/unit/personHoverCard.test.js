import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

const host = vi.hoisted(() => ({ load: null }))

vi.mock('frappe-ui', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    BottomSheet: defineComponent({
      props: { open: Boolean },
      setup:
        (props, { slots }) =>
        () =>
          props.open ? h('div', { 'data-sheet': '' }, slots.default()) : null,
    }),
    HoverCard: defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h('div', { 'data-hover-card': '' }, slots.trigger()),
    }),
    Avatar: () => null,
    Button: () => null,
  }
})
vi.mock('@/composables/phoneLayout', async () => {
  const { ref } = await import('vue')
  host.isTouch = ref(false)
  return { isTouch: host.isTouch }
})
vi.mock('@/composables/phone', () => ({ useBackClose: vi.fn() }))
vi.mock('@/composables/inboxPeople', () => ({
  useRecordPeople: () => ({ find: () => null, load: host.load }),
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    getUser: () => ({ email: 'ana@example.com', role: 'Sales User' }),
    getUserLabel: () => 'Ana Silva',
  }),
}))
vi.mock('@/components/UserAvatar.vue', () => ({ default: () => null }))

const { default: PersonHoverCard } = await import(
  '@/components/Inbox/PersonHoverCard.vue'
)

let app, root

// the card's name inside a row that opens on click
function render(props, onRowClick) {
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(() =>
    h('div', { onClick: onRowClick }, [h(PersonHoverCard, props)]),
  )
  app.config.globalProperties.__ = (text) => text
  app.mount(root)
}

afterEach(() => {
  app?.unmount()
  root?.remove()
  host.isTouch.value = false
})

// a press with `pointerType`, then the click it ends in; no type: a click with no press (a screen reader)
async function tap(pointerType) {
  const name = root.querySelector('[data-person]')
  if (pointerType) {
    name.dispatchEvent(
      new PointerEvent('pointerdown', { pointerType, bubbles: true }),
    )
  }
  name.click()
  await nextTick()
}

describe('PersonHoverCard', () => {
  it('opens on hover with a mouse: a click opens no sheet and reaches the row', async () => {
    const onRowClick = vi.fn()
    render({ user: 'ana' }, onRowClick)
    expect(root.querySelector('[data-hover-card]').textContent).toBe(
      'Ana Silva',
    )
    await tap('mouse')
    expect(root.querySelector('[data-sheet]')).toBeNull()
    expect(onRowClick).toHaveBeenCalledOnce()
  })

  it('opens the card in a sheet on a finger tap, and not the row under it', async () => {
    host.load = vi.fn()
    const onRowClick = vi.fn()
    render({ person: { label: 'Ana', phone: '+91 98' } }, onRowClick)
    await tap('touch')
    const sheet = root.querySelector('[data-sheet]')
    expect(sheet.textContent).toContain('Ana')
    expect(sheet.textContent).toContain('+91 98')
    expect(onRowClick).not.toHaveBeenCalled()
    expect(host.load).toHaveBeenCalled()
  })

  it('goes by the device for a click with no press', async () => {
    render({ user: 'ana' })
    await tap()
    expect(root.querySelector('[data-sheet]')).toBeNull()
    host.isTouch.value = true
    await tap()
    expect(root.querySelector('[data-sheet]')).not.toBeNull()
  })
})
