// A replaced page's right-click: Open standard page where the app's page has no menu of its own; none in a record dialog.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, markRaw, nextTick } from 'vue'

const { push } = vi.hoisted(() => ({ push: vi.fn() }))

vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal()),
  useRouter: () => ({ push }),
}))
vi.mock('@/composables/tabTitle', () => ({ useTabTitle: () => {} }))

import ReplacedPage from '@/components/ReplacedPage.vue'

const Page = markRaw({
  props: ['name'],
  render() {
    return h('div', { class: 'h-full', 'data-page': '' }, this.name)
  },
})

let app

afterEach(() => {
  app?.unmount()
  app = undefined
  push.mockReset()
  document.body.innerHTML = ''
})

async function render(props) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () =>
      h(ReplacedPage, {
        replacement: { component: Page },
        pageProps: { name: 'SV-1' },
        ...props,
      }),
  })
  app.config.globalProperties.__ = globalThis.__
  app.mount(host)
  await nextTick()
  return host
}

async function rightClick(element) {
  const event = new MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    clientX: 10,
    clientY: 10,
  })
  element.dispatchEvent(event)
  for (let i = 0; i < 5; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  return event
}

const shownItems = () => [...document.querySelectorAll("[role='menuitem']")]

describe("a replaced page's right-click", () => {
  it('offers Open standard page, which opens the standard route', async () => {
    const standardRoute = { path: '/site-visit/SV-1', query: { standard: '1' } }
    const host = await render({ standardRoute })
    expect(host.querySelector('[data-page]').textContent).toBe('SV-1')
    await rightClick(host.querySelector('[data-page]'))
    const items = shownItems()
    expect(items.map((item) => item.textContent.trim())).toEqual([
      'Open standard page',
    ])
    items[0].click()
    await nextTick()
    expect(push).toHaveBeenCalledWith(standardRoute)
  })

  it('keeps the browser menu without a standard route, as in a record dialog', async () => {
    const host = await render()
    const event = await rightClick(host.querySelector('[data-page]'))
    expect(event.defaultPrevented).toBe(false)
    expect(shownItems()).toEqual([])
  })
})
