import { createResource } from 'frappe-ui'
import { computed, ref } from 'vue'

const integrations = ref({})
export const defaultCallingMedium = ref('')
let integrationsResource = null

/**
 * Fetch which call integrations are on, once, on first use. Not at import:
 * record scripts import this module before main.js sets frappe-ui's
 * resourceFetcher, and a request sent that early gets the desk's HTML.
 */
export function loadTelephony() {
  integrationsResource ??= createResource({
    url: 'crm.api.integrations.ui.is_call_integration_enabled',
    method: 'GET',
    cache: 'Is Call Integration Enabled',
    auto: true,
    onSuccess: (data) => {
      integrations.value = data.integrations || {}
      defaultCallingMedium.value = data.default_calling_medium
    },
  })
  return integrationsResource
}

/** Whether any call integration is on; reading it starts the fetch. */
export const callEnabled = computed(() => {
  loadTelephony()
  return Object.values(integrations.value).some(Boolean)
})

export function setEnabled(name, value) {
  integrations.value[name] = value
}

export function useTelephony() {
  loadTelephony()
  const allIntegrations = computed(() =>
    Object.entries(integrations.value).map(([name, enabled]) => ({
      name,
      enabled,
    })),
  )

  function isEnabled(name) {
    return Boolean(integrations.value[name])
  }

  const isAnyEnabled = computed(() =>
    Object.values(integrations.value).some(Boolean),
  )

  return { integrations: allIntegrations, isEnabled, isAnyEnabled }
}
