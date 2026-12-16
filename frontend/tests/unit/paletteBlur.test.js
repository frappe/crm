import { createApp, h, nextTick } from 'vue'
import {
  Combobox,
  ComboboxInput,
  ComboboxOption,
  ComboboxOptions,
} from '@headlessui/vue'

const { keepRowOnBlur } = await import(
  '@/components/CommandPalette/usePaletteInput'
)

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))

// The palette's shape: a nullable Combobox, static options, the first row highlighted
async function mountPalette(listeners) {
  const host = document.createElement('div')
  document.body.append(host)
  const picked = []
  const app = createApp({
    render: () =>
      h(
        Combobox,
        {
          as: 'div',
          nullable: true,
          'onUpdate:modelValue': (row) => picked.push(row),
          ...listeners,
        },
        () => [
          h(ComboboxInput),
          h(ComboboxOptions, { static: true, hold: true }, () =>
            ['Lead A', 'Lead B'].map((row) =>
              h(ComboboxOption, { value: row }, () => row),
            ),
          ),
        ],
      ),
  })
  app.mount(host)
  const input = host.querySelector('input')
  input.focus()
  input.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
  )
  await nextTick()
  await frame()
  return { app, input, picked }
}

describe('palette input losing focus', () => {
  test('headlessui alone runs the highlighted row on blur', async () => {
    const { app, input, picked } = await mountPalette({})
    input.dispatchEvent(new FocusEvent('blur'))
    expect(picked).toEqual(['Lead A'])
    app.unmount()
  })

  test('a tab or window switch runs no row', async () => {
    const { app, input, picked } = await mountPalette({
      onBlurCapture: keepRowOnBlur,
    })
    input.dispatchEvent(new FocusEvent('blur'))
    expect(picked).toEqual([])
    app.unmount()
  })

  test('Enter still runs the highlighted row', async () => {
    const { app, input, picked } = await mountPalette({
      onBlurCapture: keepRowOnBlur,
    })
    input.dispatchEvent(new FocusEvent('blur'))
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    )
    expect(picked).toEqual(['Lead A'])
    app.unmount()
  })
})
