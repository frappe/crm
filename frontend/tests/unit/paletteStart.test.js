import {
  backCommandPalette,
  isCommandPaletteAtStart,
  openCommandPaletteLevel,
  openCommandPaletteOn,
  setCommandPaletteScope,
} from '@/composables/useCommandPalette'

vi.mock('@/composables/hashLayer', () => ({
  createHashLayer: () => ({
    isOpen: { value: true },
    open: async () => {},
    close: async () => {},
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
