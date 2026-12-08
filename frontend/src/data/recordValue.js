import { useDocument } from '@/data/document'
import { getScript } from '@/data/script'
import { getMeta } from '@/stores/meta'
import { applyFieldChange } from '@/utils/recordStatus'
import { getWritableChanges } from '@/utils/recordPage'
import { until } from '@vueuse/core'
import { call } from 'frappe-ui'
import { toRaw } from 'vue'

/**
 * Set one field of a record from outside its page, as its page would: the
 * record scripts' hook for the field runs first and may stop the change (a
 * Lost status asks for a reason, and Cancel stops it). Saves the field with
 * what the hook added. True when saved, false when the hook stopped it.
 */
export async function setRecordValue(doctype, name, fieldname, value) {
  if (!(await hasRecordScripts(doctype))) {
    await saveValues(doctype, name, { [fieldname]: value })
    return true
  }
  const { document, triggerOnChange } = useDocument(doctype, name)
  await loadWithScripts(document)
  const runHook = (next) => triggerOnChange(fieldname, next)
  if (!(await applyFieldChange(document.doc, fieldname, value, runHook))) {
    // the cached record stays as saved, so its page reloads it on the next visit
    document.setDoc(structuredClone(toRaw(document.originalDoc)))
    return false
  }
  const meta = getMeta(doctype).doctypeMeta.value
  const values = getWritableChanges(meta, document.doc, document.originalDoc)
  try {
    await saveValues(doctype, name, { ...values, [fieldname]: value })
  } finally {
    await document.reload()
  }
  return true
}

async function hasRecordScripts(doctype) {
  const { scripts, hasNoScripts } = getScript(doctype)
  await scripts.list?.promise?.catch(() => {})
  return !hasNoScripts.value
}

// a record cached from an earlier visit may be stale; its scripts run once
async function loadWithScripts(document) {
  if (document.get.loading) await until(() => document.get.loading).toBe(false)
  else await document.reload()
  if (document.get.error) throw document.get.error
  await until(() => document.scriptsLoaded).toBeTruthy()
}

function saveValues(doctype, name, values) {
  return call('frappe.client.set_value', { doctype, name, fieldname: values })
}
