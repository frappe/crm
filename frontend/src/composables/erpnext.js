import { createResource } from 'frappe-ui'
import { computed, ref } from 'vue'

const canView = ref(false)
let canViewResource = null

/**
 * Whoever can read ERPNext Quotations sees the deal Quotations tab. Asked once,
 * on first read, not at import: record scripts import this module before
 * main.js sets frappe-ui's resourceFetcher.
 */
export const canViewQuotations = computed(() => {
  canViewResource ??= createResource({
    url: 'crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings.can_view_quotations',
    cache: 'Can View Quotations',
    auto: true,
    onSuccess: (data) => (canView.value = Boolean(data)),
  })
  return canView.value
})
