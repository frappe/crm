import { call, getCachedResource } from 'frappe-ui'
import { computed, reactive, ref } from 'vue'

const API = 'crm.api.doctype_page'

/**
 * The DocType page's draft of its settings: the values changed on the
 * Settings tab, over get_doctype_page's `settings` (`pageResource`). Save sends
 * only the changed keys; a refusal stays as `refusal` ({ keys, message }) until
 * one of those keys changes again.
 */
export function useSettingsDraft(doctype, pageResource) {
  const edits = reactive({})
  const refusal = ref(null)
  const saved = computed(() => pageResource.data?.settings || {})

  /** A setting's value in the draft, else as saved. */
  function get(key) {
    return key in edits ? edits[key] : saved.value[key]
  }

  function set(key, value) {
    if (value === saved.value[key]) delete edits[key]
    else edits[key] = value
    if (refusal.value?.keys.includes(key)) refusal.value = null
  }

  /** `{ key: value }` of the settings that differ from what is saved. */
  const changes = computed(() =>
    Object.fromEntries(
      Object.entries(edits).filter(
        ([key, value]) => value !== saved.value[key],
      ),
    ),
  )
  const isDirty = computed(() => Object.keys(changes.value).length > 0)

  /** Saves the changed settings; a refusal is kept and thrown. */
  async function save() {
    const values = changes.value
    refusal.value = null
    try {
      update(await call(`${API}.save_doctype_settings`, { doctype, values }))
    } catch (error) {
      refusal.value = { keys: Object.keys(values), message: getMessage(error) }
      throw error
    }
  }

  /** Puts `keys` back to the app's values on this site (a standard doctype's), and out of the draft. */
  async function reset(keys) {
    let page = null
    for (const property of keys)
      page = await call(`${API}.reset_doctype_setting`, { doctype, property })
    for (const key of keys) delete edits[key]
    if (page) update(page)
  }

  // the page's answer, and the doctype's meta lists and record pages read
  function update(page) {
    pageResource.setData(page)
    for (const key of Object.keys(edits)) delete edits[key]
    getCachedResource(['Meta', doctype])?.reload()
  }

  function discard() {
    restore({})
  }

  /** The draft as a plain object, for undo. */
  function snapshot() {
    return { ...changes.value }
  }

  function restore(values) {
    for (const key of Object.keys(edits)) delete edits[key]
    Object.assign(edits, values)
    refusal.value = null
  }

  return {
    get,
    set,
    changes,
    isDirty,
    refusal,
    save,
    reset,
    discard,
    snapshot,
    restore,
  }
}

/** Frappe's reason as text: its messages may hold HTML. */
export function getMessage(error) {
  const message = error?.messages?.at(-1) || error?.message || ''
  return message.replace(/<[^>]+>/g, '').trim() || __('Could not save')
}
