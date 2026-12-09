import { describe, expect, it, vi } from 'vitest'

const whatsapp = vi.hoisted(() => ({}))
vi.mock('@/composables/whatsapp', async () => {
  const { ref } = await import('vue')
  Object.assign(whatsapp, {
    whatsappEnabled: ref(true),
    focusWhatsAppMessage: ref(false),
  })
  return whatsapp
})
vi.mock('@/components/Activities/WhatsAppTab.vue', () => ({
  default: { name: 'WhatsAppTab' },
}))
vi.mock('@/components/Icons/WhatsAppIcon.vue', () => ({
  default: { name: 'WhatsAppIcon' },
}))
const router = vi.hoisted(() => ({ replace: vi.fn() }))
vi.mock('@/router', () => ({ default: router }))

const { getWhatsAppTab } = await import('@/components/Activities/whatsAppTab')

describe('getWhatsAppTab', () => {
  it('leaves templates to the message box: no tab action', () => {
    const tab = getWhatsAppTab()
    expect(tab.action).toBeUndefined()
    expect(tab.props).toBeUndefined()
  })

  it("opens the tab at its message box from Activity's New menu", () => {
    const { menuItem } = getWhatsAppTab()
    expect(menuItem.label).toBe('WhatsApp message')
    menuItem.run()
    expect(whatsapp.focusWhatsAppMessage.value).toBe(true)
    expect(router.replace).toHaveBeenCalledWith({ hash: '#whatsapp' })
  })

  it('shows only while WhatsApp is enabled, on a saved record', () => {
    const { hidden } = getWhatsAppTab()
    const record = { isNew: false }
    expect(hidden(record)).toBe(false)
    expect(hidden({ isNew: true })).toBe(true)
    whatsapp.whatsappEnabled.value = false
    expect(hidden(record)).toBe(true)
  })
})
