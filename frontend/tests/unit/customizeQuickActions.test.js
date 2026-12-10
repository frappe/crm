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

describe('Arrange page quick actions card', () => {
  it('opens the Quick actions list from a click anywhere on the card', async () => {
    const { root, unmount } = mount()
    expect(isListOpen()).toBe(false)
    await click(root.querySelector('[data-row]'))
    expect(isListOpen()).toBe(true)
    unmount()
  })

  it('has one control, Edit, so nothing nests in a button', async () => {
    const { root, unmount } = mount()
    const card = root.querySelector('[data-quick-actions-card]')
    expect(card.tagName).toBe('DIV')
    const buttons = [...card.querySelectorAll('button')]
    expect(buttons.map((button) => button.textContent.trim())).toEqual(['Edit'])
    await click(buttons[0])
    expect(isListOpen()).toBe(true)
    unmount()
  })
})
