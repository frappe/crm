import { describe, expect, it, vi } from 'vitest'

const whatsapp = vi.hoisted(() => ({}))
vi.mock('@/composables/whatsapp', async () => {
  const { ref } = await import('vue')
  Object.assign(whatsapp, {
    whatsappEnabled: ref(true),
    showWhatsAppTemplates: ref(false),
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

const { getWhatsAppTab } = await import('@/components/Activities/whatsAppTab')

describe('getWhatsAppTab', () => {
  const router = { replace: vi.fn() }

  it('sends a template from its +, with no template button in the box', () => {
    const tab = getWhatsAppTab(router)
    expect(tab.props).toEqual({ templateButton: false })
    expect(tab.action.label).toBe('Send template')
    tab.action.run()
    expect(whatsapp.showWhatsAppTemplates.value).toBe(true)
  })

  it("opens the tab at its message box from Activity's New menu", () => {
    const { menuItem } = getWhatsAppTab(router).action
    expect(menuItem.label).toBe('WhatsApp message')
    menuItem.run()
    expect(whatsapp.focusWhatsAppMessage.value).toBe(true)
    expect(router.replace).toHaveBeenCalledWith({ hash: '#whatsapp' })
  })

  it('shows only while WhatsApp is enabled', () => {
    const { condition } = getWhatsAppTab(router)
    expect(condition()).toBe(true)
    whatsapp.whatsappEnabled.value = false
    expect(condition()).toBe(false)
  })
})
