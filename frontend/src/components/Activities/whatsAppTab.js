import WhatsAppTab from '@/components/Activities/WhatsAppTab.vue'
import WhatsAppIcon from '@/components/Icons/WhatsAppIcon.vue'
import { whatsappEnabled } from '@/composables/whatsapp'
import { markRaw } from 'vue'

// The old Lead and Deal pages have a WhatsApp tab of this name: it patches
// theirs with the same component, so they draw it as before.
export const whatsAppTab = {
  name: 'WhatsApp',
  icon: markRaw(WhatsAppIcon),
  component: markRaw(WhatsAppTab),
  condition: () => whatsappEnabled.value,
}
