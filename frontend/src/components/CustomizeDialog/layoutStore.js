import { call, createResource } from 'frappe-ui'

/**
 * The Customize dialog's one door to where layouts are kept: the crm.api.customize
 * API. A part is `Details` or `Side Panel`; its layout comes as plain sections
 * (see layoutMoves.js) with the doctype's fields.
 */
const API = 'crm.api.customize'

/** The saved layout of a part, cached, so a reopened dialog draws at once. */
export function createLayoutResource(doctype, part) {
  return createResource({
    url: `${API}.get_form_layout`,
    method: 'GET',
    params: { doctype, part },
    cache: ['customizeFormLayout', doctype, part],
    auto: true,
  })
}

export function getDefaultLayout(doctype, part) {
  return get('get_form_layout', { doctype, part, default: 1 })
}

/** Saves a part; `sections` null keeps the layout and saves field changes only. */
export function saveLayout({
  doctype,
  part,
  sections,
  tabs,
  fields,
  newFields,
}) {
  return call(`${API}.save_form_layout`, {
    doctype,
    part,
    sections,
    tabs,
    fields,
    new_fields: newFields,
  })
}

export function resetLayout(doctype, part) {
  return call(`${API}.reset_form_layout`, { doctype, part })
}

export function getLinkTargets(query) {
  return get('ui.get_link_targets', { query, limit: 200 })
}

function get(method, params) {
  return createResource({ url: `${API}.${method}`, method: 'GET' }).fetch(
    params,
  )
}
