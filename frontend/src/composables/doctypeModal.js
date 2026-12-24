import { ref } from 'vue'

const show = ref(false)
const doctype = ref('')
const name = ref('')
const title = ref('')
const callbacks = ref({})

/** Open a saved record's dialog to edit it; `callbacks.afterUpdate(doc)` runs once it saves. */
function showModal({
  name: _name,
  doctype: _doctype,
  title: _title = '',
  callbacks: _callbacks = {},
}) {
  name.value = _name
  doctype.value = _doctype
  title.value = _title
  callbacks.value = _callbacks
  show.value = true
}

function closeModal() {
  show.value = false
  callbacks.value = {}
}

function triggerCallback(event, ...args) {
  callbacks.value[event]?.(...args)
}

export function useDoctypeModal() {
  return {
    show,
    doctype,
    name,
    title,
    showModal,
    closeModal,
    triggerCallback,
  }
}
