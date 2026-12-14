import { createResource } from 'frappe-ui'

const answers = {}

/**
 * Whether the user may `permType` (create, email, …) records of `doctype`, as
 * Frappe's own check answers it: false until the answer comes. Each pair is asked once.
 */
export function hasPermission(doctype, permType) {
  const key = JSON.stringify([doctype, permType])
  answers[key] ??= createResource({
    url: 'frappe.client.has_permission',
    method: 'GET',
    params: { doctype, docname: '', perm_type: permType },
    auto: true,
  })
  return Boolean(answers[key].data?.has_permission)
}

export function hasCreatePermission(doctype) {
  return hasPermission(doctype, 'create')
}
