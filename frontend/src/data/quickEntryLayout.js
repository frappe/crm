import { createResource } from 'frappe-ui'

/**
 * A doctype's Quick Entry layout, which its record dialog draws. One resource
 * per doctype, kept in IndexedDB, so a list can load it ahead of the first
 * click and the dialog draws its form in the first frame.
 */
export function getQuickEntryLayout(doctype) {
  return createResource({
    url: 'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_fields_layout',
    cache: ['Quick Entry', doctype],
    params: { doctype, type: 'Quick Entry' },
    auto: true,
  })
}
