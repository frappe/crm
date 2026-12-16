import { createApp, h } from 'vue'

const { default: CommandPaletteRow } = await import(
  '@/components/CommandPalette/CommandPaletteRow.vue'
)

function render(command, props = {}) {
  const root = document.createElement('div')
  const app = createApp({
    render: () => h(CommandPaletteRow, { command, active: false, ...props }),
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

  it('is a link when it has an address: a plain click is the row, a Ctrl click a new tab', () => {
    const root = render({ title: 'Kwame' }, { href: '/crm/leads/L-1' })
    const link = root.querySelector('a')
    expect(link.getAttribute('href')).toBe('/crm/leads/L-1')
    const plain = new MouseEvent('click', { bubbles: true, cancelable: true })
    link.dispatchEvent(plain)
    expect(plain.defaultPrevented).toBe(true)
    const ctrl = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      ctrlKey: true,
    })
    link.dispatchEvent(ctrl)
    expect(ctrl.defaultPrevented).toBe(false)
    const parent = vi.fn()
    root.addEventListener('mousedown', parent)
    link.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, metaKey: true }),
    )
    expect(parent).not.toHaveBeenCalled()
    link.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    expect(parent).toHaveBeenCalledOnce()
  })

  it('shows why it matched beside the title, marked, and its keys', () => {
    const root = render(
      {
        title: 'Fatima Reddy',
        aliases: ['+91 98450 12276'],
        keys: ['Shift', '↵'],
      },
      { query: '98450' },
    )
    expect(root.querySelector('mark').textContent).toBe('98450')
    expect(root.textContent).toContain('+91 98450 12276')
    expect(
      [...root.querySelectorAll('kbd')].map((k) => k.textContent.trim()),
    ).toEqual(['Shift', '↵'])
    const phone = render(
      { title: 'Fatima Reddy', keys: ['Tab'] },
      { touch: true },
    )
    expect(phone.querySelector('kbd')).toBe(null)
  })

  it('draws no value when the title holds the text', () => {
    const root = render(
      { title: 'Kwame Sharma', aliases: ['kwame.sharma@x.io'] },
      { query: 'sharma' },
    )
    expect(root.querySelector('mark')).toBe(null)
  })
})
