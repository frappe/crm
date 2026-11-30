import { createResource } from 'frappe-ui'

const answers = {}

/**
 * Whether the user may create `doctype` records, as Frappe's own check
 * answers it: false until the answer comes. Each doctype is asked once.
 */
export function hasCreatePermission(doctype) {
  answers[doctype] ??= createResource({
    url: 'frappe.client.has_permission',
    method: 'GET',
    params: { doctype, docname: '', perm_type: 'create' },
    auto: true,
  })
  return Boolean(answers[doctype].data?.has_permission)
}
