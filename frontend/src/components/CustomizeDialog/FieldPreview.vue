<!-- A Details field as the page draws it, inert: its label and its value for the record behind the dialog; at the end of the label line, "Custom" or "Not saved" for a field that is not the doctype's own (CustomFieldBadge) and a quiet mark when it has a condition. -->
<template>
  <div class="relative">
    <FormControl
      class="pointer-events-none"
      inert
      size="sm"
      :type="field.fieldtype === 'Check' ? 'checkbox' : 'text'"
      :label="field.label || field.fieldname"
      :required="Boolean(field.reqd)"
      :modelValue="
        field.fieldtype === 'Check'
          ? Boolean(record.doc?.[field.fieldname])
          : text
      "
      :placeholder="field.is_new ? __('New field') : ''"
      readonly
    />
    <span class="absolute right-0 top-0 flex h-4 items-center gap-1.5">
      <CustomFieldBadge :field="field" size="sm" />
      <ConditionMark :field="field" :fields="fields" />
    </span>
  </div>
</template>

<script setup>
import { FormControl } from 'frappe-ui'
import { computed, inject } from 'vue'
import ConditionMark from './ConditionMark.vue'
import CustomFieldBadge from './CustomFieldBadge.vue'
import { getFieldText } from './fieldValue'
import { CUSTOMIZE_RECORD } from './keys'

const props = defineProps({
  field: { type: Object, required: true },
  /** The doctype's fields by fieldname, to say its conditions in words. */
  fields: { type: Object, required: true },
})

const record = inject(CUSTOMIZE_RECORD)
const text = computed(() =>
  getFieldText(props.field, record.doc, record.titles?.data),
)
</script>
