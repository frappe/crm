<!-- A Table MultiSelect in a phone form: the picked values, which open CRM's sheet to add or remove them. -->
<template>
  <PhonePickerBox
    :label="field.label"
    :required="Boolean(field.reqd)"
    :description="field.description"
    :error="error"
    :display="display"
    :placeholder="field.placeholder"
    :disabled="!linkField"
    :expanded="open"
    @open="open = true"
  />
  <TableMultiSelectSheet
    v-if="linkField"
    v-model:open="open"
    :model-value="modelValue || []"
    :link-field="linkField"
    :filters="field.filters"
    :title="field.label"
    @update:model-value="pick"
  />
</template>

<script setup>
import TableMultiSelectSheet from '@/components/Controls/TableMultiSelectSheet.vue'
import { computed, ref } from 'vue'
import PhonePickerBox from './PhonePickerBox.vue'

defineOptions({ inheritAttrs: false })

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: Array, default: () => [] },
  error: { type: [String, Array], default: undefined },
})

const emit = defineEmits(['update:modelValue', 'change'])

const open = ref(false)

// the child table's Link column holds each picked value
const linkField = computed(() =>
  props.field.childFields?.find(
    (child) => ['Link', 'User'].includes(child.fieldtype) && child.options,
  ),
)

const display = computed(() => {
  const fieldname = linkField.value?.fieldname
  const values = (props.modelValue || []).map((row) => row[fieldname])
  if (values.length <= 2) return values.join(', ')
  return `${values.slice(0, 2).join(', ')} +${values.length - 2}`
})

function pick(rows) {
  emit('update:modelValue', rows)
  emit('change', rows)
}
</script>
