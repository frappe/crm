<!-- A Date or Datetime in a phone form: CRM's calendar sheet, with a time input for a Datetime. -->
<template>
  <PhonePickerBox
    :label="field.label"
    :required="Boolean(field.reqd)"
    :description="field.description"
    :error="error"
    :display="display"
    :placeholder="
      field.placeholder ||
      (withTime ? __('Select date and time') : __('Select date'))
    "
    :expanded="open"
    @open="open = true"
  />
  <DatePickerSheet
    v-model:open="open"
    :model-value="modelValue || ''"
    :title="field.label"
    :with-time="withTime"
    :required="Boolean(field.reqd)"
    @update:model-value="pick"
  />
</template>

<script setup>
import DatePickerSheet from '@/components/Controls/DatePickerSheet.vue'
import { dayjs } from 'frappe-ui'
import { computed, ref } from 'vue'
import PhonePickerBox from './PhonePickerBox.vue'

// the box and the sheet are siblings, so the box takes no stray attributes
defineOptions({ inheritAttrs: false })

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: String, default: null },
  error: { type: [String, Array], default: undefined },
})

const emit = defineEmits(['update:modelValue', 'change'])

const open = ref(false)
const withTime = computed(() => props.field.fieldtype === 'Datetime')

const display = computed(() => {
  if (!props.modelValue) return ''
  return dayjs(props.modelValue).format(
    withTime.value ? 'D MMM YYYY, h:mm a' : 'D MMM YYYY',
  )
})

function pick(value) {
  emit('update:modelValue', value || null)
  emit('change', value || null)
}
</script>
