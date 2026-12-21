import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  useTemplateRef,
} from 'vue'

vi.mock('@/components/ContextMenu/ActionContextMenu.vue', () => ({
  default: { render: () => null },
}))

const { default: AppHeader } = await import(
  '@/components/Layouts/AppHeader.vue'
)
const { default: LayoutHeader } = await import('@/components/LayoutHeader.vue')
const { appHeaderHost, useAppHeaderHost } = await import(
  '@/composables/appHeaderHost'
)

// a page that hosts the header in its column while `shown`
const HostingPage = {
  setup() {
    const host = useTemplateRef('host')
    useAppHeaderHost(host)
    return () => h('section', [h('div', { ref: 'host', 'data-host': '' })])
  },
}

let root, app
const shown = ref(true)

function mount() {
  root = document.createElement('div')
  document.body.appendChild(root)
  app = createApp({
    setup: () => () =>
      h('div', [
        h('header', { 'data-layout': '' }, [h(AppHeader)]),
        shown.value ? h(HostingPage) : null,
      ]),
  })
  app.mount(root)
}

afterEach(() => {
  app.unmount()
  root.remove()
  shown.value = true
})

const header = () => root.querySelector('#app-header')
const settle = async () => {
  for (let i = 0; i < 3; i++) await nextTick()
}

// a page with its LayoutHeader title; `hosts` gives the header a place in its column
const page = (title, hosts) =>
  defineComponent({
    setup() {
      const host = useTemplateRef('host')
      if (hosts) useAppHeaderHost(host)
      return () =>
        h('main', [
          h(LayoutHeader, null, {
            'left-header': () => h('span', { 'data-title': title }, title),
          }),
          h('div', { ref: 'host', 'data-host': '' }),
        ])
    },
  })

describe('app header host', () => {
  it('moves the header into the page column and back when the page leaves', async () => {
    mount()
    await nextTick()
    expect(appHeaderHost.value).toBe(root.querySelector('[data-host]'))
    expect(header().closest('[data-host]')).not.toBeNull()

    shown.value = false
    await nextTick()
    await nextTick()
    expect(appHeaderHost.value).toBeNull()
    expect(header().closest('[data-layout]')).not.toBeNull()
  })

  it("puts each page's title in the header as pages come and go", async () => {
    // the hosting page leaves in the same patch the next page's header teleports in
    const pages = { inbox: page('Inbox', true), leads: page('Leads', false) }
    const current = ref('inbox')
    root = document.createElement('div')
    document.body.appendChild(root)
    app = createApp({
      setup: () => () =>
        h('div', [
          h('header', { 'data-layout': '' }, [h(AppHeader)]),
          h(pages[current.value], { key: current.value }),
        ]),
    })
    app.mount(root)
    const title = () => header().querySelector('[data-title]')?.dataset.title
    for (const [name, place] of [
      ['inbox', '[data-host]'],
      ['leads', '[data-layout]'],
      ['inbox', '[data-host]'],
      ['leads', '[data-layout]'],
    ]) {
      current.value = name
      await settle()
      expect(title()).toBe(name === 'inbox' ? 'Inbox' : 'Leads')
      expect(header().closest(place)).not.toBeNull()
      expect(document.querySelectorAll('#app-header')).toHaveLength(1)
    }
  })

  it('leaves the header in the layout with no page hosting it', async () => {
    shown.value = false
    mount()
    await nextTick()
    expect(header().closest('[data-layout]')).not.toBeNull()
  })
})
