// Where a minimized call's pill sits (composables/callPill.js): the corner, above a page's
// writer band, left of an open floating email writer, and the deck with an email pill.
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  KeepAlive,
  createApp,
  defineComponent,
  h,
  nextTick,
  reactive,
  ref,
} from 'vue'

const writerState = reactive({ open: false, floating: false })
vi.mock('@framework/ui/components/Composer', () => ({
  emailWriterState: writerState,
}))

const { useCallPillBand, useCallPillPlace } = await import(
  '@/composables/callPill'
)

const rect = (element, { top, left, width, height }) => {
  element.getBoundingClientRect = () => ({
    top,
    left,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
  })
}

let root, app, place
const visible = ref(true)
const bandShown = ref(true)

function mount({ band } = {}) {
  window.innerWidth = 1280
  window.innerHeight = 800
  root = document.createElement('div')
  document.body.appendChild(root)
  app = createApp(
    defineComponent({
      setup() {
        const pill = ref(null)
        const lane = ref(null)
        place = useCallPillPlace(pill, visible)
        if (band) useCallPillBand(lane, bandShown)
        return () =>
          h('div', [
            h('div', {
              ref: (element) => {
                if (element)
                  rect(element, { top: 736, left: 936, width: 320, height: 40 })
                pill.value = element
              },
              'data-call-pill': '',
            }),
            band
              ? h('div', {
                  ref: (element) => {
                    if (element) rect(element, band)
                    lane.value = element
                  },
                })
              : null,
          ])
      },
    }),
  )
  app.mount(root)
}

// jsdom has no ResizeObserver: a resize makes useElementBounding measure again
const settle = async () => {
  for (let i = 0; i < 3; i++) await nextTick()
  window.dispatchEvent(new Event('resize'))
  await nextTick()
}

afterEach(() => {
  app.unmount()
  root.remove()
  document.querySelectorAll('[data-email-window]').forEach((el) => el.remove())
  visible.value = true
  bandShown.value = true
  writerState.open = false
  writerState.floating = false
})

describe('call pill place', () => {
  it('sits in the bottom-right corner, as the email pill', async () => {
    mount()
    await settle()
    expect(place.value).toEqual({ bottom: '24px', right: '24px' })
  })

  it('rises above a writer band that reaches the corner', async () => {
    mount({ band: { top: 740, left: 600, width: 680, height: 48 } })
    await settle()
    expect(place.value.bottom).toBe('68px')
  })

  it('stays down when the band ends short of the corner, or hides', async () => {
    mount({ band: { top: 740, left: 200, width: 500, height: 48 } })
    await settle()
    expect(place.value.bottom).toBe('24px')
    app.unmount()
    root.remove()
    mount({ band: { top: 740, left: 600, width: 680, height: 48 } })
    bandShown.value = false
    await settle()
    expect(place.value.bottom).toBe('24px')
  })

  it("rises above a list's footer at the window's foot, not one higher up", async () => {
    mount({ band: { top: 755, left: 240, width: 1040, height: 45 } })
    await settle()
    expect(place.value.bottom).toBe('53px')
    app.unmount()
    root.remove()
    mount({ band: { top: 400, left: 240, width: 1040, height: 45 } })
    await settle()
    expect(place.value.bottom).toBe('24px')
  })

  it('drops the band of a page kept alive out of view', async () => {
    const Footer = defineComponent({
      setup() {
        const footer = ref(null)
        useCallPillBand(footer, true)
        return () =>
          h('div', {
            ref: (element) => {
              if (element)
                rect(element, { top: 755, left: 240, width: 1040, height: 45 })
              footer.value = element
            },
          })
      },
    })
    const showFooter = ref(true)
    root = document.createElement('div')
    document.body.appendChild(root)
    app = createApp(
      defineComponent({
        setup() {
          const pill = ref(null)
          place = useCallPillPlace(pill, visible)
          return () =>
            h('div', [
              h('div', { ref: pill }),
              h(KeepAlive, null, [showFooter.value ? h(Footer) : h('span')]),
            ])
        },
      }),
    )
    app.mount(root)
    await settle()
    expect(place.value.bottom).toBe('53px')
    showFooter.value = false
    await settle()
    expect(place.value.bottom).toBe('24px')
    showFooter.value = true
    await settle()
    expect(place.value.bottom).toBe('53px')
  })

  async function openWriter(box) {
    const writer = document.createElement('div')
    writer.dataset.emailWindow = ''
    rect(writer, box)
    document.body.appendChild(writer)
    mount()
    writerState.open = true
    writerState.floating = true
    await settle()
  }

  it('moves left of an open floating email writer that covers the corner', async () => {
    await openWriter({ top: 300, left: 700, width: 556, height: 476 })
    expect(place.value.right).toBe('596px')
  })

  it('stays in the corner when the writer is dragged away from it', async () => {
    await openWriter({ top: 300, left: 100, width: 556, height: 476 })
    expect(place.value.right).toBe('24px')
  })

  it("stops at the window's left edge beside a writer too wide to pass", async () => {
    await openWriter({ top: 300, left: 200, width: 1056, height: 476 })
    expect(place.value.right).toBe('936px')
  })

  it('folds an email pill behind it, fans out on hover, and clears the marks when it goes', async () => {
    mount()
    await settle()
    expect(document.body.dataset.callDeck).toBe('folded')
    expect(document.body.style.getPropertyValue('--call-pill-bottom')).toBe(
      '24px',
    )

    const pill = root.querySelector('[data-call-pill]')
    pill.dispatchEvent(new Event('pointerover', { bubbles: true }))
    await nextTick()
    expect(document.body.dataset.callDeck).toBe('fanned')

    vi.useFakeTimers()
    root.dispatchEvent(new Event('pointerover', { bubbles: true }))
    vi.advanceTimersByTime(250)
    vi.useRealTimers()
    await nextTick()
    expect(document.body.dataset.callDeck).toBe('folded')

    visible.value = false
    await nextTick()
    expect(document.body.dataset.callDeck).toBeUndefined()
    expect(document.body.style.getPropertyValue('--call-pill-bottom')).toBe('')
  })

  it('hands the deck to the other pill when the first one hides', async () => {
    const other = ref(false)
    const second = createApp({
      setup() {
        useCallPillPlace(ref(null), other)
        return () => null
      },
    })
    second.mount(document.createElement('div'))
    mount()
    await settle()
    other.value = true
    visible.value = false
    await nextTick()
    expect(document.body.dataset.callDeck).toBe('folded')

    other.value = false
    await nextTick()
    expect(document.body.dataset.callDeck).toBeUndefined()
    second.unmount()
  })
})
