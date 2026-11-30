import { getMeta } from '@/stores/meta'
import {
  getLockReason,
  getLockedFieldKeys,
  getWorkflow,
} from '@/utils/recordPage'
import { createResource } from 'frappe-ui'
import { computed, onBeforeUnmount, watch } from 'vue'

/**
 * Makes a record's fields read-only while it cannot be edited (see
 * getLockReason), through the document's field property overrides, so the
 * side panel, Details and child grids all follow. Overrides a Form Script set
 * are put back when the lock lifts or the page closes.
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

  const lockReason = computed(() =>
    getLockReason({
      meta: meta.value,
      doc: document.doc,
      canWrite: Boolean(permissions.data?.permissions?.write),
      roles: roles.data || null,
    }),
  )

  const childMetas = {}
  const getChildMeta = (doctype) =>
    (childMetas[doctype] ??= getMeta(doctype).doctypeMeta).value

  const lockedKeys = computed(() =>
    getLockedFieldKeys({
      meta: meta.value,
      reason: lockReason.value,
      getChildMeta,
    }),
  )

  // key -> the read_only override it had before this page locked it
  const previous = new Map()

  function unlock(key) {
    const overrides = document.fieldPropertyOverrides[key]
    const value = previous.get(key)
    if (value === undefined) delete overrides.read_only
    else overrides.read_only = value
    previous.delete(key)
  }

  function lock(key) {
    const overrides = (document.fieldPropertyOverrides[key] ??= {})
    previous.set(key, overrides.read_only)
    overrides.read_only = 1
  }

  watch(
    lockedKeys,
    (keys) => {
      const wanted = new Set(keys)
      for (const key of [...previous.keys()]) {
        if (!wanted.has(key)) unlock(key)
      }
      for (const key of wanted) {
        if (!previous.has(key)) lock(key)
      }
    },
    { immediate: true },
  )

  onBeforeUnmount(() => [...previous.keys()].forEach(unlock))

  return { lockReason }
}
