<template>
  <div class="flex min-h-0">
    <!-- a click on the empty stage selects the form -->
    <div
      class="min-w-0 flex-1 overflow-y-auto bg-surface-gray-1 px-8 py-8 dark:bg-surface-base"
      @click="select({ kind: 'form' })"
    >
      <FormEditorCard
        :model
        :selection
        :pickable
        :field-noun="fieldNoun"
        :max-columns="maxColumns"
        @select="select"
        @add="add"
        @remove="remove"
      />
    </div>
    <FormEditorPanel
      class="w-80 shrink-0 overflow-y-auto border-s border-outline-gray-1 bg-surface-elevation-2"
      :model
      :selection
      :max-columns="maxColumns"
      :field-noun="fieldNoun"
      :locked-hint="lockedHint"
      :mandatory-hint="mandatoryHint"
      @select="select"
      @remove="remove"
    >
      <template #field-extra="scope">
        <slot name="field-extra" v-bind="scope" />
      </template>
    </FormEditorPanel>
  </div>
</template>

<script setup>
import FormEditorCard from './FormEditorCard.vue'
import FormEditorPanel from './FormEditorPanel.vue'
import { rowFromField } from './formModel'
import { useFormEditor } from './useFormEditor'
import { toRef } from 'vue'

/*
 * The editor on a wide screen: the form in its card on a darker stage, and
 * the 320px panel for what is selected. It changes `model` in place.
 */
const props = defineProps({
  // a form editor model (formModel.js)
  model: { type: Object, required: true },
  // fields of the doctype that can go on the form: { fieldname, label, fieldtype, options, reqd }
  catalog: { type: Array, default: () => [] },
  toRow: { type: Function, default: rowFromField },
  maxColumns: { type: Number, default: 2 },
  fieldNoun: { type: String, required: true },
  lockedHint: { type: String, required: true },
  mandatoryHint: { type: String, default: '' },
})
const emit = defineEmits(['removed', 'added'])
// { kind: 'form' | 'section' | 'field', key }
const selection = defineModel('selection', {
  type: Object,
  default: () => ({ kind: 'form', key: '' }),
})

const { pickable, select, add, remove } = useFormEditor(
  toRef(props, 'model'),
  selection,
  {
    catalog: () => props.catalog,
    toRow: (field) => props.toRow(field),
    onRemoved: (row) => emit('removed', row),
    onAdded: (row) => emit('added', row),
  },
)
</script>
