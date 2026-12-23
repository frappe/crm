// Content that opens and closes by its height (components/SmoothHeight.vue)
import SmoothHeight from '@/components/SmoothHeight.vue'
import { HEIGHTS_AT_ONCE } from '@/composables/smoothHeight'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, KeepAlive, nextTick, reactive, ref } from 'vue'

// a layout for jsdom: the content is `height` tall, the frame as its style says
let height, observers
class FakeResizeObserver {
  constructor(callback) {
    this.callback = callback
  }
  observe() {
    observers.add(this)
  }
  disconnect() {
    observers.delete(this)
  }
}
const layOut = () => [...observers].forEach((observer) => observer.callback())

let app, root, props, atOnce
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  observers = new Set()
  height = 100
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function () {
      return { height: parseFloat(this.style.height || height) }
    },
  )
})
afterEach(() => {
  app.unmount()
  root.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function mount(options) {
  props = reactive({ open: true, ...options })
  atOnce = ref(false)
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(() => h(SmoothHeight, props, () => h('p', 'Body')))
  app.provide(HEIGHTS_AT_ONCE, atOnce)
  app.mount(root)
}
const frame = () => root.firstElementChild
const body = () => root.querySelector('p')

async function setOpen(open) {
  props.open = open
  await nextTick()
}

describe('SmoothHeight', () => {
  it('moves from nothing to the content, on to what it grows to, then rests', async () => {
    mount({ open: false })
    expect(body()).toBeNull()
    await setOpen(true)
    expect(body()).not.toBeNull()
    expect(frame().style.height).toBe('0px')
    layOut()
    expect(frame().style.height).toBe('100px')
    // an email's iframe has loaded
    vi.advanceTimersByTime(300)
    height = 340
    layOut()
    expect(frame().style.height).toBe('340px')
    vi.advanceTimersByTime(600)
    expect(frame().style.height).toBe('')
    expect(observers.size).toBe(0)
  })

  it('closes from its height, and drops the content once closed', async () => {
    mount()
    await setOpen(false)
    expect(frame().style.height).toBe('100px')
    expect(frame().hasAttribute('inert')).toBe(true)
    layOut()
    expect(frame().style.height).toBe('0px')
    expect(body()).not.toBeNull()
    vi.advanceTimersByTime(600)
    await nextTick()
    expect(body()).toBeNull()
  })

  it('keeps the same content for the next open with `keep`', async () => {
    mount({ keep: true })
    const first = body()
    await setOpen(false)
    vi.advanceTimersByTime(600)
    await setOpen(true)
    expect(body()).toBe(first)
  })

  it('turns back from where it is', async () => {
    mount()
    await setOpen(false)
    layOut()
    frame().style.height = '40px'
    await setOpen(true)
    expect(frame().style.height).toBe('40px')
    layOut()
    expect(frame().style.height).toBe('100px')
  })

  it('moves to the new height when what it follows changes', async () => {
    mount({ follow: false })
    props.follow = true
    await nextTick()
    expect(frame().style.height).toBe('100px')
    height = 122
    layOut()
    expect(frame().style.height).toBe('122px')
  })

  it('leaves what toggles inside to the outer height while that moves', async () => {
    const inner = ref(false)
    mount({ open: false })
    app.unmount()
    app = createApp(() =>
      h(SmoothHeight, props, () =>
        h(SmoothHeight, { open: inner.value }, () => h('p', 'Body')),
      ),
    )
    app.mount(root)
    await setOpen(true)
    inner.value = true
    await nextTick()
    const [outerFrame, innerFrame] = root.querySelectorAll('.smooth-height')
    expect(outerFrame.style.height).toBe('0px')
    expect(innerFrame.style.height).toBe('')
    vi.advanceTimersByTime(600)
    await nextTick()
    inner.value = false
    await nextTick()
    expect(outerFrame.style.height).toBe('')
    expect(innerFrame.style.height).toBe('100px')
  })

  it('stops when it unmounts on the way', async () => {
    mount()
    await setOpen(false)
    app.unmount()
    expect(observers.size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('rests when a KeepAlive takes it out, and lets go of closed content', async () => {
    const isShown = ref(true)
    mount()
    app.unmount()
    app = createApp(() =>
      h(KeepAlive, () =>
        isShown.value
          ? h(SmoothHeight, { ...props, keep: true }, () => h('p', 'Body'))
          : h('i'),
      ),
    )
    app.mount(root)
    await setOpen(false)
    const kept = frame()
    isShown.value = false
    await nextTick()
    await nextTick()
    expect(kept.style.height).toBe('')
    expect(kept.querySelector('p')).toBeNull()
  })

  it('switches at once where asked to', async () => {
    mount({ open: false })
    atOnce.value = true
    await setOpen(true)
    expect(body()).not.toBeNull()
    expect(frame().style.height).toBe('')
    expect(observers.size).toBe(0)
    await setOpen(false)
    await nextTick()
    expect(body()).toBeNull()
  })
})
