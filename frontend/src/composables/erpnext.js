import { createResource } from 'frappe-ui'
import { computed, ref } from 'vue'

const API = 'crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings'

/**
 * Whoever can read ERPNext Quotations sees the deal Quotations tab. Asked once,
 * on first read, not at import: record scripts import this module before
 * main.js sets frappe-ui's resourceFetcher.
 */
export const canViewQuotations = askOnce('can_view_quotations')

/** Whoever can create ERPNext Quotations sees the deal's Create Quotation. */
export const canCreateQuotations = askOnce('can_create_quotations')

// a server gate that is false until it answers, asked once a session
function askOnce(method) {
  const allowed = ref(false)
  let resource = null
  return computed(() => {
    resource ??= createResource({
      url: `${API}.${method}`,
      cache: method,
      auto: true,
      onSuccess: (data) => (allowed.value = Boolean(data)),
    })
    return allowed.value
  })
}
