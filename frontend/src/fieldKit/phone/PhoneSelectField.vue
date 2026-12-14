<!-- A Select or Autocomplete in a phone form: its choices in CRM's sheet. An Autocomplete
     also takes the searched text as a value of its own. -->
<template>
  <SheetPicker
    :model-value="modelValue ?? ''"
    :options="field.reqd ? choices : [EMPTY, ...choices]"
    :sheet-title="field.label"
    :required="Boolean(field.reqd)"
    :allow-custom="isAutocomplete"
    @update:model-value="pick"
  >
    <template #target="{ open, togglePopover }">
      <PhonePickerBox
        :label="field.label"
        :required="Boolean(field.reqd)"
        :description="field.description"
        :error="error"
        :display="display"
        :placeholder="field.placeholder"
        :expanded="open"
        @open="togglePopover"
      />
    </template>
  </SheetPicker>
</template>

<script setup>
import SheetPicker from '@/components/Controls/SheetPicker.vue'
import { computed } from 'vue'
import PhonePickerBox from './PhonePickerBox.vue'

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: [String, Number], default: null },
  error: { type: [String, Array], default: undefined },
})

const emit = defineEmits(['update:modelValue', 'change'])

// SheetPicker offers Clear for an empty choice
const EMPTY = { label: '', value: '' }

const isAutocomplete = computed(() => props.field.fieldtype === 'Autocomplete')

// a script's labelled choices, else the newline-joined options, as the kit reads them
const choices = computed(() => {
  const choices =
    props.field.choices ||
    (props.field.options || '')
      .split('\n')
      .map((value) => ({ label: value, value }))
  return choices.filter((choice) => choice.value !== '')
})

const display = computed(() => {
  const value = props.modelValue
  if (value == null || value === '') return ''
  const choice = choices.value.find((choice) => choice.value == value)
  return String(choice?.label ?? value)
})

function pick(value) {
  emit('update:modelValue', value)
  emit('change', value)
}
</script>
