<!-- A Table field in a CRM form: CRM's grid, whose cells and column settings stay CRM's
     until they move to the kit (frappe/crm#3812). Its row dialog draws through the kit. -->
<template>
  <div class="space-y-1.5">
    <FormLabel :label="field.label" :required="field.reqd" />
    <Grid
      v-model="rows"
      v-model:parent="doc"
      :doctype="field.options"
      :parentDoctype="parentDoctype"
      :parentFieldname="field.fieldname"
      :readOnly="Boolean(field.readOnly)"
    />
    <p v-if="field.description" class="text-p-sm text-ink-gray-5">
      {{ __(field.description) }}
    </p>
  </div>
</template>

<script setup>
import Grid from '@/components/Controls/Grid.vue'
import { DocKey } from '@framework/ui/fields'
import { FormLabel } from 'frappe-ui'
import { computed, inject, provide } from 'vue'

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: Array, default: () => [] },
  /** The record's doctype, the grid's parent. */
  parentDoctype: { type: String, required: true },
  /** CRM's grid events: the record's `triggerOnChange` and friends, and a script's overrides. */
  events: { type: Object, required: true },
})

const emit = defineEmits(['update:modelValue', 'change'])

const record = inject(DocKey)
const doc = computed({
  get: () => record.value,
  set: () => {},
})

// the grid writes its rows itself and reports them; rows have no commit of their own here
const rows = computed({
  get: () => props.modelValue || [],
  set: (value) => emit('update:modelValue', value),
})

provide('triggerOnChange', props.events.onChange)
provide('triggerButton', props.events.onButton)
provide('triggerOnRowAdd', props.events.onRowAdd)
provide('triggerOnRowRemove', props.events.onRowRemove)
provide('fieldPropertyOverrides', props.events.overrides)
</script>
