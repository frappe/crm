import { createApp, h } from 'vue'

const { default: CommandPaletteRow } = await import(
  '@/components/CommandPalette/CommandPaletteRow.vue'
)

function render(command) {
  const root = document.createElement('div')
  const app = createApp({
    render: () => h(CommandPaletteRow, { command, active: false }),
  })
  app.config.globalProperties.__ = (text) => text
  app.mount(root)
  return root
}

describe('CommandPaletteRow', () => {
  it('greys an action that is off, with its reason at the end', () => {
    const root = render({
      title: 'Convert to deal',
      icon: 'lucide-arrow-right',
      disabled: true,
      subtitle: 'Lead is lost',
    })
    const row = root.firstElementChild
    expect(row.getAttribute('aria-disabled')).toBe('true')
    expect(row.className).toContain('text-ink-gray-4')
    expect(row.textContent).toContain('Lead is lost')
  })

  it('reads as a plain row while the action is on', () => {
    const root = render({ title: 'Convert to deal' })
    expect(root.firstElementChild.hasAttribute('aria-disabled')).toBe(false)
  })
})
