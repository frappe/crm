import { call, toast } from 'frappe-ui'

async function shouldCreateProductInERPNext() {
  try {
    const [enabled, syncProducts] = await Promise.all([
      getERPNextSetting('enabled'),
      getERPNextSetting('sync_products'),
    ])
    return !!enabled && !!syncProducts
  } catch {
    return false
  }
}

function getERPNextSetting(field) {
  return call('frappe.client.get_single_value', {
    doctype: 'ERPNext CRM Settings',
    field,
  })
}

/**
 * Create a `doctype` record in its create form with `values` filled, after
 * closing the caller's dialog (`close`); `callback(doc)` runs once it is saved.
 */
export async function createDocument(doctype, values, close, callback) {
  if (!doctype) return
  if (doctype === 'CRM Product' && (await shouldCreateProductInERPNext())) {
    close?.()
    toast.info(__('Create products as Items in ERPNext'))
    window.open('/app/item/new', '_blank')
    return
  }
  close?.()
  // loaded on use: the page script engine's host imports this file
  const { createRecord } = await import('@/utils/createRecord')
  return createRecord(doctype, values || {}, callback)
}
