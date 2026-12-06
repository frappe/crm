import WhatsAppTab from '@/components/Activities/WhatsAppTab.vue'
import WhatsAppIcon from '@/components/Icons/WhatsAppIcon.vue'
import { whatsappEnabled } from '@/composables/whatsapp'
import { markRaw } from 'vue'

// The old Deal page has a WhatsApp tab of this name: it patches its own with
// the same component, so it draws it as before.
export const whatsAppTab = {
  name: 'WhatsApp',
  icon: markRaw(WhatsAppIcon),
  component: markRaw(WhatsAppTab),
  condition: () => whatsappEnabled.value,
}
