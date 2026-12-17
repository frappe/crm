import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'

const open = ref(false)
vi.mock('@/composables/fieldFinder', () => ({
  isFieldFinderOpen: open,
  closeFieldFinder: vi.fn(async () => (open.value = false)),
  toggleFieldFinder: vi.fn(async () => (open.value = !open.value)),
}))

const { default: FieldFinder } = await import('@/components/FieldFinder.vue')
const { handleKeydown } = await import('@/utils/shortcutEngine')

const groups = [
  {
    name: 'panel',
    label: 'Side panel',
    items: [{ key: 'panel:email', label: 'Email', suffix: 'Person' }],
  },
  {
    name: 'details',
    label: 'Details',
    items: [{ key: 'details:source', label: 'Source', suffix: 'Lead' }],
  },
]

let app
afterEach(() => {
  app?.unmount()
  open.value = false
  document.body.innerHTML = ''
})

const settle = async () => {
  for (let i = 0; i < 5; i++) {
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

async function render(enabled = true) {
  const picks = []
  const host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () =>
      h(FieldFinder, {
        label: 'Find a field',
        enabled,
        getGroups: (query) =>
          groups.map((group) => ({
            ...group,
            items: group.items.filter((item) =>
              item.label.toLowerCase().includes(query.toLowerCase()),
            ),
          })),
        onPick: (item, group) => picks.push([item.key, group]),
      }),
  })
  app.config.globalProperties.__ = globalThis.__
  app.mount(host)
  await settle()
  return picks
}

const rows = () =>
  [...document.querySelectorAll('[role="option"]')].map((row) =>
    [...row.querySelectorAll('span')].map((span) => span.textContent.trim()),
  )
const press = (init) =>
  handleKeydown(new KeyboardEvent('keydown', { bubbles: true, ...init }))

describe('the field finder dialog', () => {
  it('shows the rows by group while its address is open', async () => {
    await render()
    expect(rows()).toEqual([])
    open.value = true
    await settle()
    expect(rows()).toEqual([
      ['Email', 'Person'],
      ['Source', 'Lead'],
    ])
    expect(document.body.textContent).toContain('Side panel')
  })

  it('says when nothing matches', async () => {
    await render()
    open.value = true
    await settle()
    const input = document.querySelector('input[placeholder="Find a field"]')
    input.value = 'zzz'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await settle()
    expect(document.body.textContent).toContain('Nothing matches “zzz”')
  })

  it('closes, then hands the picked row to the page', async () => {
    const picks = await render()
    open.value = true
    await settle()
    document.querySelectorAll('[role="option"]')[1].click()
    await settle()
    expect(open.value).toBe(false)
    expect(picks).toEqual([['details:source', 'details']])
  })

  it('opens and closes with ⌘J, only while the page has it', async () => {
    await render(false)
    press({ key: 'j', metaKey: true })
    expect(open.value).toBe(false)
    app.unmount()
    await render(true)
    press({ key: 'j', ctrlKey: true })
    expect(open.value).toBe(true)
  })
})
