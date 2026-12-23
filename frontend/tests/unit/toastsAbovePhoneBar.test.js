import { afterEach, describe, expect, it } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref } from 'vue'
import { useToastsAbovePhoneBar } from '@/composables/phoneShell'

let app

function mount(isShown, height) {
  app = createApp(
    defineComponent({
      setup() {
        const bar = ref(null)
        useToastsAbovePhoneBar(bar)
        return () =>
          isShown.value
            ? h('nav', {
                ref: (element) => {
                  if (element)
                    Object.defineProperty(element, 'offsetHeight', {
                      value: height,
                    })
                  bar.value = element
                },
              })
            : null
      },
    }),
  )
  app.mount(document.createElement('div'))
}

const getOffset = () =>
  document.documentElement.style.getPropertyValue('--toast-offset-bottom')

afterEach(() => app?.unmount())

describe('useToastsAbovePhoneBar', () => {
  it('lifts the toasts by the bar while it shows', async () => {
    const isShown = ref(true)
    mount(isShown, 56)
    await nextTick()
    expect(getOffset()).toBe('56px')

    isShown.value = false
    await nextTick()
    await nextTick()
    expect(getOffset()).toBe('0px')
  })

  it('puts the toasts back when the page with the bar closes', async () => {
    mount(ref(true), 56)
    await nextTick()
    app.unmount()
    app = null
    await nextTick()
    expect(getOffset()).toBe('0px')
  })
})
