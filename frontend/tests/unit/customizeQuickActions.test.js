import { createApp, h, nextTick } from 'vue'
import { LayoutList } from '@/components/GenericRecord/customize/layoutList'

vi.mock('@/components/GenericRecord/RecordQuickActions.vue', () => ({
  default: { render: () => h('div', { 'data-row': '' }) },
}))

const { default: CustomizeQuickActions } = await import(
  '@/components/GenericRecord/customize/CustomizeQuickActions.vue'
)

const actions = [
  { key: 'call', label: 'Call' },
  { key: 'note', label: 'Note' },
]

function mount() {
  const root = document.createElement('div')
  document.body.append(root)
  const list = new LayoutList(
    actions.map(({ key, label }) => ({ name: key, label, isShown: true })),
    {
      order: null,
      isOrderCode: false,
      items: {},
      isItemsCode: false,
      codeItems: [],
    },
  )
  const app = createApp({
    render: () => h(CustomizeQuickActions, { list, actions }),
  })
  app.config.globalProperties.__ = __
  app.config.warnHandler = () => {}
  app.mount(root)
  return { root, unmount: () => (app.unmount(), root.remove()) }
}

async function click(element) {
  element.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
  element.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await nextTick()
  await nextTick()
}

const isListOpen = () => document.body.textContent.includes('Quick actions')

const getEdit = (root) =>
  root.querySelector('[data-quick-actions-card] > button')

async function flush() {
  for (let i = 0; i < 4; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 20))
}

describe('Arrange page quick actions card', () => {
  // a real browser sends a click anywhere on the card to Edit's ::after
  it("stretches Edit's click area over the card", () => {
    const { root, unmount } = mount()
    const card = root.querySelector('[data-quick-actions-card]')
    expect(card.classList).toContain('relative')
    expect(getEdit(root).className).toMatch(/after:absolute after:inset-0/)
    unmount()
  })

  it('has one control, Edit, the trigger, so nothing nests in a button', async () => {
    const { root, unmount } = mount()
    const card = root.querySelector('[data-quick-actions-card]')
    expect(card.tagName).toBe('DIV')
    const buttons = [...card.querySelectorAll('button')]
    expect(buttons.map((button) => button.textContent.trim())).toEqual(['Edit'])
    expect(buttons[0].getAttribute('aria-haspopup')).toBe('dialog')
    await click(buttons[0])
    expect(isListOpen()).toBe(true)
    unmount()
  })

  // the first row's grip took focus and opened its tooltip, so Esc took two presses
  it('focuses the list, with no tooltip, and one Esc closes it back to Edit', async () => {
    const { root, unmount } = mount()
    const edit = getEdit(root)
    edit.focus()
    await click(edit)
    await flush()
    expect(document.activeElement.getAttribute('aria-label')).toBe(
      'Quick actions',
    )
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
    document.activeElement.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    await flush()
    expect(isListOpen()).toBe(false)
    expect(document.activeElement).toBe(edit)
    unmount()
  })
})
