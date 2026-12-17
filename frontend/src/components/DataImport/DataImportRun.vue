<!-- One import the dialog host keeps (composables/dataImportDialog): it holds the
     import's state and its live progress while the dialog is closed, and hands
     the state to its slot, the dialog. -->
<template>
  <slot :dataImport="dataImport" />
</template>

<script setup>
import { useDataImport } from '@framework/ui/components/DataImport'
import { ref, watch } from 'vue'

const props = defineProps({
  /** The import to open; null for a new one. */
  name: { type: String, default: null },
  /** A new import's doctype, from the list it was started on. */
  doctype: { type: String, default: '' },
})

// update:name, update:running and update:doctype follow the import (its first
// save names it); end: a run stopped, with the import; missing: no import has
// the name it was opened with
const emit = defineEmits([
  'update:name',
  'update:running',
  'update:doctype',
  'end',
  'missing',
])

const importName = ref(props.name)
watch(importName, (value) => emit('update:name', value))

const dataImport = useDataImport(importName, {
  doctype: props.doctype || undefined,
})

watch(dataImport.running, (running, wasRunning) => {
  emit('update:running', running)
  if (wasRunning && !running) emit('end', dataImport.doc.value)
})

watch(
  () => dataImport.doc.value.reference_doctype,
  (doctype) => doctype && emit('update:doctype', doctype),
)

watch(dataImport.loading, (loading, wasLoading) => {
  if (wasLoading && !loading && importName.value && !dataImport.doc.value.name)
    emit('missing')
})
</script>
