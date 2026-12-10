import { createResource } from 'frappe-ui'

// one per doctype for the tab's life; saving the layout reloads it
const layouts = new Map()

/**
 * A doctype's Quick Entry layout, which its record dialog draws. Loaded once
 * per tab and kept in IndexedDB, so a list can load it ahead of the first
 * click, and a dialog draws its form at once and asks for it no more.
 */
export function getQuickEntryLayout(doctype) {
  if (!layouts.has(doctype)) {
    layouts.set(
      doctype,
      createResource({
        url: 'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_fields_layout',
        method: 'GET',
        cache: ['Quick Entry', doctype],
        params: { doctype, type: 'Quick Entry' },
        auto: true,
      }),
    )
  }
  return layouts.get(doctype)
}
