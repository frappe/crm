import { effectScope } from 'vue'
import { usePaletteInput } from '@/components/CommandPalette/usePaletteInput'
import {
  backCommandPalette,
  isCommandPaletteAtStart,
  openCommandPaletteLevel,
  openCommandPaletteOn,
  setCommandPaletteScope,
} from '@/composables/useCommandPalette'

const layer = vi.hoisted(() => ({ close: vi.fn(async () => {}) }))
vi.mock('@/composables/hashLayer', () => ({
  createHashLayer: () => ({
    isOpen: { value: true },
    open: async () => {},
    close: layer.close,
    isClosing: () => false,
  }),
}))

describe('where the palette opened', () => {
  const level = { title: 'Go to', children: async () => [{ title: 'Leads' }] }

  it('is its start: Esc closes from the scope `/` opened it on', async () => {
    await openCommandPaletteOn({ scope: 'CRM Lead' })
    expect(isCommandPaletteAtStart()).toBe(true)
    setCommandPaletteScope('CRM Deal')
    expect(isCommandPaletteAtStart()).toBe(false)
  })

  it('is its start on the level G opened, not on a level under it', async () => {
    await openCommandPaletteOn({ command: level })
    expect(isCommandPaletteAtStart()).toBe(true)
    openCommandPaletteLevel(level, [])
    expect(isCommandPaletteAtStart()).toBe(false)
    expect(backCommandPalette()).toBe(true)
    expect(isCommandPaletteAtStart()).toBe(true)
  })
})

describe('Esc in the palette', () => {
  const level = { title: 'Go to', children: async () => [{ title: 'Leads' }] }
  const escape = () =>
    new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
  let onEscape

  beforeEach(() => {
    layer.close.mockClear()
    onEscape = effectScope().run(() => usePaletteInput()).onEscape
  })

  // headlessui marks the Esc that closes its open list handled, so the dialog
  // never sees it: the palette closes itself
  it('closes at once on the level a key opened it on', async () => {
    await openCommandPaletteOn({ command: level })
    const event = escape()
    onEscape(event)
    expect(event.defaultPrevented).toBe(true)
    expect(layer.close).toHaveBeenCalledOnce()
  })

  it('steps back to the root from a level opened there, then closes', async () => {
    await openCommandPaletteOn()
    openCommandPaletteLevel(level, [])
    onEscape(escape())
    expect(layer.close).not.toHaveBeenCalled()
    onEscape(escape())
    expect(layer.close).toHaveBeenCalledOnce()
  })
})
