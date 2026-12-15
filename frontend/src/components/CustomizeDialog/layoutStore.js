import { reloadFieldsLayouts } from '@/data/quickEntryLayout'
import { call, createResource } from 'frappe-ui'

/**
 * The Customize dialog's one door to where layouts are kept: the crm.api.customize
 * API. A part is `{ type, doctype, parentDoctype }` (see parts.js); its layout
 * comes as plain sections (see layoutMoves.js) with the doctype's fields.
 */
const API = 'crm.api.customize'

// the part's identity as the API takes it; a row part names its record's
// doctype, whose read permission and table the API checks. A Design part
// (the DocType page's Design mode) reads and writes the DocType itself.
const partParams = (part) => ({
  ...fieldParams(part),
  part: part.type,
})

/** The saved layout of a part, cached, so a reopened dialog draws at once. */
export function createLayoutResource(part) {
  return createResource({
    url: `${API}.get_form_layout`,
    method: 'GET',
    params: partParams(part),
    cache: ['customizeFormLayout', part.doctype, part.type, part.mode].filter(
      Boolean,
    ),
    auto: true,
  })
}

export function getDefaultLayout(part) {
  return get('get_form_layout', { ...partParams(part), default: 1 })
}

const layoutParts = new Map()

/**
 * A doctype's tables, for the switcher's Table rows: once per tab, kept in
 * IndexedDB. In Design (`mode`) it also says which app ships each part.
 */
export function getLayoutParts(doctype, mode = null) {
  const key = mode ? `${doctype}:${mode}` : doctype
  if (!layoutParts.has(key))
    layoutParts.set(
      key,
      createResource({
        url: `${API}.get_layout_parts`,
        method: 'GET',
        params: mode ? { doctype, mode } : { doctype },
        cache: ['customizeLayoutParts', doctype, mode].filter(Boolean),
        auto: true,
      }),
    )
  return layoutParts.get(key)
}

/**
 * Saves a part; `sections` null keeps the layout and saves field changes only.
 * The forms that draw the part's layout load it again.
 */
export async function saveLayout(part, { sections, tabs, fields, newFields }) {
  const saved = await call(`${API}.save_form_layout`, {
    ...partParams(part),
    sections,
    tabs,
    fields,
    new_fields: newFields,
  })
  afterSave(part)
  return saved
}

export async function resetLayout(part) {
  const saved = await call(`${API}.reset_form_layout`, partParams(part))
  afterSave(part)
  return saved
}

// a table placed or taken out changes the Table rows group
function afterSave(part) {
  reloadFieldsLayouts(part.doctype, part.type)
  if (['Details', 'Quick Entry'].includes(part.type))
    for (const [key, parts] of layoutParts)
      if (key === part.doctype || key.startsWith(`${part.doctype}:`))
        parts.reload()
}

/** Whether a custom field can be deleted, and how many records have a value in it. */
export function getFieldUsage(part, fieldname) {
  return get('get_custom_field_usage', { ...fieldParams(part), fieldname })
}

/** Deletes a custom field for everyone; it leaves every layout of its doctype. */
export async function deleteCustomField(part, fieldname) {
  const deleted = await call(`${API}.delete_custom_field`, {
    ...fieldParams(part),
    fieldname,
  })
  reloadFieldsLayouts(part.doctype)
  return deleted
}

/**
 * Renames a DocType's own field (Design only): its values and every CRM
 * layout that places it move with it.
 */
export async function renameField(part, fieldname, newFieldname) {
  // rename_field is Design only: it takes no mode
  const renamed = await call(`${API}.rename_field`, {
    ...fieldParams({ ...part, mode: null }),
    fieldname,
    new_fieldname: newFieldname,
  })
  reloadFieldsLayouts(part.doctype)
  return renamed
}

// a field's doctype as the field methods take it: no part
function fieldParams({ doctype, parentDoctype, mode }) {
  return {
    doctype,
    ...(parentDoctype && { parent_doctype: parentDoctype }),
    ...(mode && { mode }),
  }
}

export function getLinkTargets(query) {
  return get('ui.get_link_targets', { query, limit: 200 })
}

/** Child tables a Table field can hold; `hasLinkField` keeps the ones a Table MultiSelect can. */
export function getChildTables(query, hasLinkField = false) {
  return get('ui.get_child_tables', {
    query,
    limit: 200,
    has_link_field: hasLinkField ? 1 : 0,
  })
}

function get(method, params) {
  return createResource({ url: `${API}.${method}`, method: 'GET' }).fetch(
    params,
  )
}
