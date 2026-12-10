import { beforeEach, describe, expect, it, vi } from 'vitest'

// frappe-ui keeps the scheme in module state, so load a fresh copy per test
async function init() {
  vi.resetModules()
  const { initColorScheme } = await import('@/utils/colorScheme')
  initColorScheme()
}

describe('initColorScheme', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
  })

  it('opens in light when no scheme is saved', async () => {
    await init()
    expect(localStorage.getItem('theme')).toBe('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })

  it('keeps a scheme the user saved', async () => {
    localStorage.setItem('theme', 'dark')
    await init()
    expect(localStorage.getItem('theme')).toBe('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('keeps system when the user chose it', async () => {
    localStorage.setItem('theme', 'system')
    await init()
    expect(localStorage.getItem('theme')).toBe('system')
  })
})
