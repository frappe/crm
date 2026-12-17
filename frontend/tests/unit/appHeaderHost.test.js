import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref, useTemplateRef } from 'vue'

vi.mock('@/components/Telephony/CallUI.vue', () => ({
  default: { name: 'CallUI', render: () => h('i', { 'data-call-ui': '' }) },
}))

const { default: AppHeader } = await import(
  '@/components/Layouts/AppHeader.vue'
)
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

describe('app header host', () => {
  it('moves the header into the page column and back when the page leaves', async () => {
    mount()
    await nextTick()
    expect(appHeaderHost.value).toBe(root.querySelector('[data-host]'))
    expect(header().closest('[data-host]')).not.toBeNull()
    const callUI = root.querySelector('[data-call-ui]')

    shown.value = false
    await nextTick()
    await nextTick()
    expect(appHeaderHost.value).toBeNull()
    expect(header().closest('[data-layout]')).not.toBeNull()
    // one call UI, kept across the move, so a call in progress keeps its state
    expect(root.querySelectorAll('[data-call-ui]')).toHaveLength(1)
    expect(root.querySelector('[data-call-ui]')).toBe(callUI)
  })

  it('leaves the header in the layout with no page hosting it', async () => {
    shown.value = false
    mount()
    await nextTick()
    expect(header().closest('[data-layout]')).not.toBeNull()
  })
})
