<!-- The value of one condition row, by the field's kind: a typed-in Combobox for a choice (a Link searches its records), a MultiSelect for "is one of", a DatePicker, or a TextInput. -->
<template>
  <span v-if="control === 'none'" />
  <MultiSelect
    v-else-if="control === 'many'"
    v-bind="linkSearch"
    :modelValue="Array.isArray(modelValue) ? modelValue : []"
    :options="choices"
    size="md"
    class="w-full"
    :placeholder="__('Values')"
    @update:modelValue="(value) => emit('update:modelValue', value)"
  />
  <Combobox
    v-else-if="control === 'choice'"
    v-bind="linkSearch"
    :modelValue="modelValue === '' ? null : modelValue"
    :options="choices"
    size="md"
    openOnFocus
    :placeholder="__('Value')"
    @update:modelValue="(value) => emit('update:modelValue', value ?? '')"
  />
  <DatePicker
    v-else-if="control === 'date'"
    :modelValue="modelValue"
    size="md"
    :placeholder="__('Date')"
    @update:modelValue="(value) => emit('update:modelValue', value || '')"
  />
  <TextInput
    v-else
    :type="control === 'number' ? 'number' : 'text'"
    :modelValue="modelValue"
    size="md"
    :placeholder="__('Value')"
    @update:modelValue="onTyped"
  />
</template>

<script setup>
import { Combobox, DatePicker, MultiSelect, TextInput } from 'frappe-ui'
import { computed } from 'vue'
import { getSelectOptions } from './conditionPresets'
import { MANY, NO_VALUE, getFieldKind } from './conditionText'
import { useLinkSearch } from './conditionValues'

const props = defineProps({
  /** The row's field, as the dialog's state holds it; null before one is picked. */
  field: { type: Object, default: null },
  operator: { type: String, required: true },
  modelValue: { type: [String, Number, Array], default: '' },
})
const emit = defineEmits(['update:modelValue'])

const kind = computed(() => getFieldKind(props.field))
const isLink = computed(() => props.field?.fieldtype === 'Link')
const control = computed(() => {
  if (!props.field || NO_VALUE.includes(props.operator)) return 'none'
  if (MANY.includes(props.operator)) return 'many'
  return kind.value
})

const search = useLinkSearch(
  () => (isLink.value ? props.field.options : null),
  () => [props.modelValue].flat(),
)
// a Link searches its records as you type; a Select's options filter in the list
const linkSearch = computed(() =>
  isLink.value
    ? {
        query: search.query.value,
        'onUpdate:query': (text) => (search.query.value = text),
        'onUpdate:open': (open) => open && (search.query.value = ''),
        filterable: false,
        loading: search.loading.value && !search.options.value.length,
      }
    : {},
)
const choices = computed(() => {
  if (isLink.value) return search.options.value
  return getSelectOptions(props.field).map((value) => ({
    label: value,
    value,
  }))
})

function onTyped(value) {
  if (control.value !== 'number' || value === '' || value == null)
    return emit('update:modelValue', value ?? '')
  const number = Number(value)
  emit('update:modelValue', Number.isNaN(number) ? value : number)
}
</script>
