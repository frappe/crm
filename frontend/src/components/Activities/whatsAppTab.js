import WhatsAppTab from '@/components/Activities/WhatsAppTab.vue'
import WhatsAppIcon from '@/components/Icons/WhatsAppIcon.vue'
import { focusWhatsAppMessage, whatsappEnabled } from '@/composables/whatsapp'
import router from '@/router'
import { markRaw } from 'vue'

/**
 * A record script's WhatsApp tab, as a page-script tab. Its message box sends
 * templates, so the tab has no action of its own; Activity's New menu lists
 * it as WhatsApp message, which opens the tab at its message box.
 */
export function getWhatsAppTab() {
  return {
    label: 'WhatsApp',
    icon: markRaw(WhatsAppIcon),
    component: markRaw(WhatsAppTab),
    hidden: (page) => page.isNew || !whatsappEnabled.value,
    menuItem: {
      label: 'WhatsApp message',
      icon: markRaw(WhatsAppIcon),
      run: () => {
        focusWhatsAppMessage.value = true
        router.replace({ hash: '#whatsapp' })
      },
    },
  }
}
