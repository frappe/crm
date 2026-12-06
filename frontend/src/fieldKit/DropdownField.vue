<!-- CRM's Dropdown fieldtype: one primary of several values, such as a contact's
     emails. Its items save and delete themselves, so the field sets no value. -->
<template>
  <PrimaryDropdown v-if="panel" v-bind="dropdown" />
  <div v-else class="space-y-1.5">
    <FormLabel :label="field.label" :required="field.reqd" />
    <div class="rounded bg-surface-gray-2">
      <PrimaryDropdown v-bind="dropdown" />
    </div>
  </div>
</template>

<script setup>
import PrimaryDropdown from '@/components/PrimaryDropdown.vue'
import { FormLabel } from 'frappe-ui'
import { computed, watch } from 'vue'

// its items save themselves, so it never sets a value
const emit = defineEmits(['update:modelValue', 'change'])

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: [String, Number], default: '' },
  items: { type: Array, default: () => [] },
  validate: { type: Function, default: null },
  create: { type: Function, default: null },
  itemPlaceholder: { type: String, default: '' },
  // the panel row's own props; the dropdown draws its own box, and the row its error
  panel: { type: Boolean, default: false },
  errorId: { type: String, default: undefined },
  error: { type: [String, Array], default: undefined },
  openPicker: { type: Boolean, default: false },
})

const dropdown = computed(() => ({
  value: props.modelValue,
  placeholder: props.field.placeholder,
  itemPlaceholder: props.itemPlaceholder,
  options: props.items,
  validate: props.validate,
  onCreate: props.create,
  label: props.field.label,
  defaultOpen: props.openPicker,
}))

// a new primary is saved and the record reloaded: like a pick, it closes the panel row, whose
// cancel would otherwise put the old value back; the commit is dropped as the record has it
watch(
  () => props.modelValue,
  (value) => props.panel && emit('change', value),
)
</script>
