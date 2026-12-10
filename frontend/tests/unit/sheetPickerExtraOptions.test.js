import { createApp, nextTick } from 'vue'

const frappeRequest = vi.fn(() =>
  Promise.resolve([{ value: 'ann@example.com', label: 'Ann' }]),
)

vi.mock('frappe-ui', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    frappeRequest: (...args) => frappeRequest(...args),
    // the sheet's content, drawn in place
    BottomSheet: defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h('div', slots.default?.()),
    }),
    TextInput: defineComponent({ setup: () => () => h('input') }),
  }
})

const { default: SheetPicker } = await import(
  '@/components/Controls/SheetPicker.vue'
)

const CURRENT_USER = [{ label: '@me', value: '@me' }]
const flush = () => new Promise((resolve) => setTimeout(resolve))
let app

async function openPicker(props) {
  const root = document.createElement('div')
  app = createApp(SheetPicker, { doctype: 'User', open: true, ...props })
  app.config.globalProperties.__ = (text) => text
  app.mount(root)
  await flush()
  await nextTick()
  return [...root.querySelectorAll('button[aria-pressed]')].map((button) =>
    button.textContent.trim(),
  )
}

afterEach(() => app?.unmount())

describe('SheetPicker extraOptions', () => {
  it('lists the extra options above the records', async () => {
    expect(await openPicker({ extraOptions: CURRENT_USER })).toEqual([
      '@me',
      'Ann',
    ])
  })

  it('lists only the records without them', async () => {
    expect(await openPicker()).toEqual(['Ann'])
  })
})
