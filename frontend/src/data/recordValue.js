import { useDocument } from '@/data/document'
import { getScript } from '@/data/script'
import { applyFieldChange } from '@/utils/recordStatus'
import { until } from '@vueuse/core'
import { call } from 'frappe-ui'
import { toRaw } from 'vue'

/**
 * Set one field of a record from outside its page, as its page's header
 * picker does: the record scripts' hook for the field runs first and may stop
 * the change (a Lost status asks for a reason, and Cancel stops it), then the
 * record saves with what the hook added, through beforeSave and afterSave,
 * with no success toast.
 * True when saved, false when a hook or the save stopped it.
 */
export async function setRecordValue(doctype, name, fieldname, value) {
  if (!(await hasRecordScripts(doctype))) {
    await call('frappe.client.set_value', {
      doctype,
      name,
      fieldname: { [fieldname]: value },
    })
    return true
  }
  const { document, triggerOnChange } = useDocument(doctype, name)
  await loadWithScripts(document)
  const runHook = (next) => triggerOnChange(fieldname, next)
  if (await applyFieldChange(document.doc, fieldname, value, runHook)) {
    // quiet, as a drop always was: the card's move says it saved
    await document.save.submit(null, { quiet: true })
    if (document.originalDoc?.[fieldname] === value) return true
  }
  // the cached record stays as saved, so its page shows it on the next visit
  document.setDoc(structuredClone(toRaw(document.originalDoc)))
  return false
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
