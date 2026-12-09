import { ref, watch } from 'vue'

// the doctype whose list page opens its create once it shows, as the palette's
// "Create lead" asks
const pendingCreate = ref(null)

/** Ask the doctype's list page, once it shows, to create a record. */
export function requestListCreate(doctype) {
  pendingCreate.value = doctype
}

/** Run `create` when a `doctype` create is asked for, now or later. */
export function onListCreateRequest(doctype, create) {
  watch(
    pendingCreate,
    (requested) => {
      if (requested !== doctype) return
      pendingCreate.value = null
      create()
    },
    { immediate: true },
  )
}
