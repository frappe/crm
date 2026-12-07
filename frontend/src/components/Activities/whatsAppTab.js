import WhatsAppTab from '@/components/Activities/WhatsAppTab.vue'
import WhatsAppIcon from '@/components/Icons/WhatsAppIcon.vue'
import {
  focusWhatsAppMessage,
  showWhatsAppTemplates,
  whatsappEnabled,
} from '@/composables/whatsapp'
import { markRaw } from 'vue'

/**
 * A record script's WhatsApp tab. Its + sends a template; Activity's New
 * menu lists it as WhatsApp message, which opens the tab at its message box.
 * The old Deal page has a WhatsApp tab of this name: it patches its own with
 * the same component, so it draws it as before, with its own template button.
 */
export function getWhatsAppTab(router) {
  return {
    name: 'WhatsApp',
    icon: markRaw(WhatsAppIcon),
    component: markRaw(WhatsAppTab),
    condition: () => whatsappEnabled.value,
    // the tab's + sends templates, so its message box leaves its own button out
    props: { templateButton: false },
    action: {
      label: 'Send template',
      icon: 'lucide-file-text',
      run: () => (showWhatsAppTemplates.value = true),
      menuItem: {
        label: 'WhatsApp message',
        icon: markRaw(WhatsAppIcon),
        run: () => {
          focusWhatsAppMessage.value = true
          router.replace({ hash: '#whatsapp' })
        },
      },
    },
  }
}
