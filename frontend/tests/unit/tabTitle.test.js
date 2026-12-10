import { useTabTitle } from '@/composables/tabTitle'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp, nextTick, ref } from 'vue'

const flush = () => new Promise((resolve) => setTimeout(resolve))

function mountWith(title) {
  const app = createApp({
    setup() {
      useTabTitle(title)
      return () => null
    },
  })
  app.mount(document.createElement('div'))
  return app
}

describe('useTabTitle', () => {
  beforeEach(() => {
    if (!document.querySelector('title'))
      document.head.append(document.createElement('title'))
    document.title = 'Notes - Cards'
  })
  afterEach(() => (document.title = ''))

  it('shows the title and puts the page title back', async () => {
    const title = ref('Legal redlines')
    const wrapper = mountWith(title)
    expect(document.title).toBe('Legal redlines')
    title.value = 'Renewal checklist'
    await nextTick()
    expect(document.title).toBe('Renewal checklist')
    wrapper.unmount()
    expect(document.title).toBe('Notes - Cards')
  })

  it('keeps the page title set meanwhile for after', async () => {
    const wrapper = mountWith(() => 'Legal redlines')
    document.title = 'Notes - List'
    await flush()
    expect(document.title).toBe('Legal redlines')
    wrapper.unmount()
    expect(document.title).toBe('Notes - List')
  })

  it('shows the page title while there is none', () => {
    const wrapper = mountWith(() => '')
    expect(document.title).toBe('Notes - Cards')
    wrapper.unmount()
  })
})
