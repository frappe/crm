import { getLockReason, getLockedFields, getWorkflow } from '@/utils/recordPage'
import { createResource } from 'frappe-ui'
import { computed, onBeforeUnmount, watch } from 'vue'

/**
 * Makes a record's fields read-only while it cannot be edited (see
 * getLockReason). The locked fieldnames go on the document as `lockedFields`,
 * which the side panel, Details and child grids read on top of Form Script
 * overrides, so a script's own read_only is never touched.
 */
export function useRecordLocks(document, meta, permissions) {
  const roles = createResource({
    url: 'frappe.core.doctype.user.user.get_current_user_roles',
    cache: 'currentUserRoles',
  })
  watch(
    () => getWorkflow(meta.value),
    (workflow) => workflow && !roles.data && roles.fetch(),
    { immediate: true },
  )

  const lockReason = computed(() => {
    // nothing locks until the permissions load; the server checks every save
    if (!permissions.fetched) return null
    return getLockReason({
      meta: meta.value,
      doc: document.doc,
      canWrite: Boolean(permissions.data?.permissions?.write),
      roles: roles.data || null,
    })
  })

  watch(
    () => getLockedFields(meta.value, lockReason.value),
    (fieldnames) => (document.lockedFields = new Set(fieldnames)),
    { immediate: true },
  )
  onBeforeUnmount(() => delete document.lockedFields)

  return { lockReason }
}

let currentRoles = null

/** The user's roles, as a workflow lock reads them; loaded once per tab. */
export async function getCurrentRoles() {
  currentRoles ||= createResource({
    url: 'frappe.core.doctype.user.user.get_current_user_roles',
    cache: 'currentUserRoles',
  })
  if (!currentRoles.data) await currentRoles.fetch()
  return currentRoles.data || []
}
