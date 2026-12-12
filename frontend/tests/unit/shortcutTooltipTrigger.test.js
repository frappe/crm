import { createApp, h, nextTick, ref } from 'vue'
import { DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui'

vi.mock('@/composables/phoneLayout', () => ({ isPhone: { value: false } }))
vi.mock('@/composables/singleKeys', () => ({ singleKeysOn: { value: true } }))

const { default: ShortcutTooltip } = await import(
  '@/components/ShortcutTooltip.vue'
)

// a menu whose trigger is a button in a ShortcutTooltip, as the record's ⋯
async function mountMenuTrigger(tooltipProps) {
  const open = ref(false)
  const root = document.createElement('div')
  document.body.appendChild(root)
  const app = createApp({
    render: () =>
      h(
        DropdownMenuRoot,
        { open: open.value, 'onUpdate:open': (v) => (open.value = v) },
        () =>
          h(DropdownMenuTrigger, { asChild: true }, () =>
            h(ShortcutTooltip, tooltipProps, () =>
              h('button', { type: 'button' }, 'More'),
            ),
          ),
      ),
  })
  app.mount(root)
  await nextTick()
  return { button: root.querySelector('button'), open, app }
}

describe('ShortcutTooltip in a menu trigger', () => {
  it.each([
    ['with a tooltip', { label: 'More actions', combo: '.' }],
    ['with the tooltip off', { label: 'More actions', disabled: true }],
  ])('passes the trigger to the button %s', async (_, props) => {
    const { button, open, app } = await mountMenuTrigger(props)
    expect(button.getAttribute('aria-haspopup')).toBe('menu')
    button.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, button: 0 }),
    )
    button.click()
    await nextTick()
    expect(open.value).toBe(true)
    app.unmount()
  })
})
