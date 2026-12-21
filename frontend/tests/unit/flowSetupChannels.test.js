import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'

// renders its attributes and prefix, so tests read state off the DOM and click buttons
vi.mock('frappe-ui', () => ({
  Button: {
    inheritAttrs: false,
    props: ['label', 'variant', 'disabled', 'loading'],
    setup:
      (props, { attrs, slots }) =>
      () =>
        h(
          'button',
          {
            ...attrs,
            'data-variant': props.variant,
            disabled: props.disabled,
          },
          [slots.prefix?.(), props.label],
        ),
  },
  Tooltip: {
    setup:
      (_, { slots }) =>
      () =>
        slots.default?.(),
  },
}))

const { default: ChannelsPiece } = await import(
  '@/components/FlowSetup/pieces/ChannelsPiece.vue'
)

describe('channels piece', () => {
  let app
  let root
  let setup

  function mountPiece({ favicon = '', steps = {}, change = false } = {}) {
    setup = {
      state: reactive({
        busy: false,
        open: { key: 'channels', change },
        steps,
      }),
      setupPreview: reactive({ channels: [], brand: { favicon } }),
      finishPiece: vi.fn(),
      cancelChange: vi.fn(),
    }
    root = document.createElement('div')
    app = createApp(ChannelsPiece)
    app.config.globalProperties.__ = __
    app.provide('flowSetup', setup)
    app.mount(root)
  }

  const chip = (label) =>
    [...root.querySelectorAll('button')].find(
      (button) => button.textContent.trim() === label,
    )
  const hint = () => root.querySelector('span.ms-auto').textContent.trim()

  afterEach(() => app?.unmount())

  it('toggles a channel on click and counts the picks', async () => {
    mountPiece()
    expect(chip('Email').getAttribute('aria-pressed')).toBe('false')
    expect(chip('Email').dataset.variant).toBe('outline')
    expect(hint()).toBe('Pick any')

    chip('Email').click()
    chip('Website form').click()
    await nextTick()
    expect(chip('Email').getAttribute('aria-pressed')).toBe('true')
    expect(chip('Email').dataset.variant).toBe('subtle')
    expect(setup.setupPreview.channels).toEqual(['email', 'form'])
    expect(hint()).toBe('2 picked')

    chip('Email').click()
    await nextTick()
    expect(chip('Email').getAttribute('aria-pressed')).toBe('false')
    expect(hint()).toBe('1 picked')
  })

  it('keeps one border width picked or not, so nothing shifts', async () => {
    mountPiece()
    chip('Email').click()
    await nextTick()
    expect(chip('Email').className).toContain('border-transparent')
    expect(chip('Spreadsheet').className).not.toContain('border')
  })

  it('shows WhatsApp and Calls as later, not pickable', () => {
    mountPiece()
    for (const label of ['WhatsApp · later', 'Calls · later']) {
      expect(chip(label).disabled).toBe(true)
      expect(chip(label).hasAttribute('aria-pressed')).toBe(false)
    }
  })

  it('sends what was picked on Continue', async () => {
    mountPiece()
    chip('Email').click()
    chip('Spreadsheet').click()
    await nextTick()
    chip('Continue').click()
    expect(setup.finishPiece).toHaveBeenCalledWith('channels', {
      line: 'Leads come from Email and Spreadsheet',
      steps: { form: 'off' },
      queue: ['email', 'import'],
    })
  })

  it('on a Change, opens only the channels added; ones taken out leave the list', async () => {
    mountPiece({
      steps: { email: 'skipped', form: 'done', import: 'off' },
      change: true,
    })
    // Email (skipped, kept as it is): tick it, take the form out, add the sheet
    chip('Email').click()
    chip('Website form').click()
    chip('Spreadsheet').click()
    await nextTick()
    chip('Continue').click()
    expect(setup.finishPiece).toHaveBeenCalledWith('channels', {
      line: 'Leads come from Email and Spreadsheet',
      steps: { form: 'off', import: 'skipped' },
      queue: ['import'],
    })
  })

  it("shows the site's favicon on Website form, a globe without one", async () => {
    mountPiece({ favicon: '/files/favicon.png' })
    const image = chip('Website form').querySelector('img')
    expect(image.getAttribute('src')).toBe('/files/favicon.png')

    image.dispatchEvent(new Event('error'))
    await nextTick()
    expect(chip('Website form').querySelector('img')).toBeNull()
    expect(chip('Website form').querySelector('.lucide-globe')).not.toBeNull()
  })
})
