import { onRecordDialogWrite } from '@/utils/recordDialog'
import { createResource } from 'frappe-ui'
import { computed, watch } from 'vue'

// one resource per record for the tab's life, so a second open draws at once
const resources = new Map()
// list rows a record was opened from, its body's first data until its own loads
const seeds = new Map()

const keyOf = (doctype, name) => `${doctype}:${name}`

/** Keep a list row as the first data of its record's body (`body.data.seed(row)`). */
export function seedRecordBody(doctype, row) {
  if (row?.name) seeds.set(keyOf(doctype, row.name), row)
}

/** Forget a record's body data, as once the record is deleted. */
export function forgetRecordBody(doctype, name) {
  resources.delete(keyOf(doctype, name))
  seeds.delete(keyOf(doctype, name))
}

/** A record's body data once loaded (useRecordBodyData), else null: what its record.js actions read. */
export function getRecordBodyData(doctype, name) {
  return resources.get(keyOf(doctype, name))?.data ?? null
}

/** Load a record's body data again, as after an action changed what it shows. */
export function reloadRecordBody(doctype, name) {
  return resources.get(keyOf(doctype, name))?.reload()
}

/**
 * The data a record script's body declares, `body.data`: `{ url, params(name),
 * seed(row) }`, a GET method, its arguments, and the part of a list row it can
 * draw before the method answers. The record dialog and the full page load it,
 * once per record: data loaded before draws at once and refreshes behind, and
 * any record dialog's save or delete (an edit, a note made from the body)
 * reloads it. `getBody()` gives the body, or null.
 *
 * Returns `data` (the method's answer, else the seed, else null), `isPartial`
 * (only the seed so far), `failed`, `reload`, and `row`, the list row the
 * record was opened from (or null), which its skeleton draws from.
 */
export function useRecordBodyData(doctype, name, getBody) {
  const spec = computed(() => (name && getBody()?.data) || null)
  const resource = computed(() =>
    spec.value?.url ? getResource(doctype, name, spec.value) : null,
  )
  const seed = computed(() => {
    const row = seeds.get(keyOf(doctype, name))
    return row && spec.value?.seed ? spec.value.seed(row) : null
  })
  const reload = () => resource.value?.reload()

  watch(resource, reload, { immediate: true })
  onRecordDialogWrite(null, reload)

  return {
    row: seeds.get(keyOf(doctype, name)) || null,
    data: computed(() => resource.value?.data ?? seed.value),
    isPartial: computed(() => !resource.value?.data && Boolean(seed.value)),
    failed: computed(
      () => Boolean(resource.value?.error) && !resource.value?.data,
    ),
    reload,
  }
}

function getResource(doctype, name, spec) {
  const key = keyOf(doctype, name)
  if (!resources.has(key)) {
    resources.set(
      key,
      createResource({
        url: spec.url,
        method: 'GET',
        params: spec.params ? spec.params(name) : { name },
      }),
    )
  }
  return resources.get(key)
}
