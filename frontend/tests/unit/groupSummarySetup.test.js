import { createApp, h, nextTick } from 'vue'

vi.mock('frappe-ui', () => ({
  Combobox: { render: () => h('div') },
  Switch: { render: () => h('div') },
  Button: {
    props: ['ariaLabel'],
    setup:
      (props, { attrs, slots }) =>
      () =>
        h('button', { ...attrs, 'aria-label': props.ariaLabel }, [
          slots.default?.(),
        ]),
  },
}))
vi.mock('@/components/DropdownSheet.vue', () => ({
  default: {
    props: ['options'],
    setup:
      (props, { slots }) =>
      () =>
        h('div', { 'data-menu': props.options.map((o) => o.label).join(',') }, [
          slots.default?.(),
        ]),
  },
}))

const { default: GroupSummarySetup } = await import(
  '@/components/GroupSummarySetup.vue'
)

function render(props) {
  const root = document.createElement('div')
  const onClearFilters = vi.fn()
  const app = createApp({
    render: () =>
      h(GroupSummarySetup, {
        doctype: 'CRM Deal',
        settings: { fields: ['status'], aggregates: [{ function: 'count' }] },
        note: '1 filter from the list',
        onClearFilters,
        ...props,
      }),
  })
  app.config.globalProperties.__ = globalThis.__
  app.mount(root)
  return { root, onClearFilters, unmount: () => app.unmount() }
}

const clearButton = (root) =>
  root.querySelector('button[aria-label="Clear filters"]')

describe('Breakdown setup', () => {
  it('shows each value as a menu button named by its pick', () => {
    const { root, unmount } = render()
    const menu = root.querySelector('[data-menu]')
    expect(menu.textContent).toBe('Count')
    expect(menu.dataset.menu).toBe('Count')
    unmount()
  })

  it('clears the list filters from the note', async () => {
    const { root, onClearFilters, unmount } = render({ canClearFilters: true })
    clearButton(root).click()
    await nextTick()
    expect(onClearFilters).toHaveBeenCalledOnce()
    unmount()
  })

  it('offers no clear without list filters', () => {
    const { root, unmount } = render()
    expect(clearButton(root)).toBeNull()
    unmount()
  })
})
