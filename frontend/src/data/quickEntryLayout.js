import { createResource } from 'frappe-ui'

// one per doctype and layout for the tab's life; saving the layout reloads it
const layouts = new Map()

/**
 * A doctype's Quick Entry layout, which its record dialog draws. Loaded once
 * per tab and kept in IndexedDB, so a list can load it ahead of the first
 * click, and a dialog draws its form at once and asks for it no more.
 */
export function getQuickEntryLayout(doctype) {
  return getFieldsLayout(doctype, 'Quick Entry')
}

/** A doctype's CRM Fields Layout of `type`, such as Required Fields, kept as Quick Entry is. */
export function getFieldsLayout(doctype, type) {
  const key = `${type}\u0000${doctype}`
  if (!layouts.has(key)) {
    layouts.set(
      key,
      createResource({
        url: 'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_fields_layout',
        method: 'GET',
        cache: [type, doctype],
        params: { doctype, type },
        auto: true,
      }),
    )
  }
  return layouts.get(key)
}
