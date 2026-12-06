<!-- CRM's Dropdown fieldtype: one primary of several values, such as a contact's
     emails. Its items save and delete themselves, so the field emits no value. -->
<template>
  <PrimaryDropdown
    :value="modelValue"
    :placeholder="field.placeholder"
    :itemPlaceholder="itemPlaceholder"
    :options="items"
    :validate="validate"
    :onCreate="create"
    :label="field.label"
  />
</template>

<script setup>
import PrimaryDropdown from '@/components/PrimaryDropdown.vue'

// its items save themselves, so it never emits a value; declared so the row's listeners do not fall through
defineEmits(['update:modelValue', 'change'])

defineProps({
  field: { type: Object, required: true },
  modelValue: { type: [String, Number], default: '' },
  items: { type: Array, default: () => [] },
  validate: { type: Function, default: null },
  create: { type: Function, default: null },
  itemPlaceholder: { type: String, default: '' },
  // the panel row's own props; the dropdown draws its own box
  panel: { type: Boolean, default: false },
  errorId: { type: String, default: undefined },
})
</script>
