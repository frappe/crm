import { createResource } from 'frappe-ui'

// one per doctype, layout type and parent for the tab's life; saving the layout reloads it
const layouts = new Map()

/**
 * A doctype's Quick Entry layout, which its record dialog draws. Loaded once
 * per tab and kept in IndexedDB, so a list can load it ahead of the first
 * click, and a dialog draws its form at once and asks for it no more.
 */
export function getQuickEntryLayout(doctype) {
  return getFieldsLayout(doctype, 'Quick Entry')
}

/**
 * A doctype's CRM Fields Layout of `type`, such as Required Fields, kept as
 * Quick Entry is. A table's Grid Row layout is its child doctype's, read with
 * the record's `parentDoctype` for its permissions.
 */
export function getFieldsLayout(doctype, type, parentDoctype = undefined) {
  const key = [type, doctype, parentDoctype].join('\u0000')
  if (!layouts.has(key)) {
    layouts.set(
      key,
      createResource({
        url: 'crm.api.record.ui.get_fields_layout',
        method: 'GET',
        cache: parentDoctype ? [type, doctype, parentDoctype] : [type, doctype],
        params: parentDoctype
          ? { doctype, type, parent_doctype: parentDoctype }
          : { doctype, type },
        auto: true,
      }),
    )
  }
  return layouts.get(key)
}

/** Loads a saved layout again wherever this tab draws it; without `type`, every layout of the doctype. */
export function reloadFieldsLayouts(doctype, type = null) {
  for (const [key, resource] of layouts) {
    const [keyType, keyDoctype] = key.split('\u0000')
    if ((!type || keyType === type) && keyDoctype === doctype) resource.reload()
  }
}
