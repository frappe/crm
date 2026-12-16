import { createResource } from 'frappe-ui'
import { ref } from 'vue'

export const whatsappEnabled = ref(false)
export const isWhatsAppInstalled = ref(false)
// the record page's WhatsApp tab: its message box takes focus once the tab
// opens (getWhatsAppTab)
export const focusWhatsAppMessage = ref(false)

createResource({
  url: 'crm.api.integrations.ui.is_whatsapp_enabled',
  method: 'GET',
  cache: 'Is WhatsApp Enabled',
  auto: true,
  onSuccess: (data) => {
    whatsappEnabled.value = Boolean(data)
  },
})

createResource({
  url: 'crm.api.integrations.ui.is_whatsapp_installed',
  method: 'GET',
  cache: 'Is WhatsApp Installed',
  auto: true,
  onSuccess: (data) => {
    isWhatsAppInstalled.value = Boolean(data)
  },
})
