<!-- CRM Fields Layout tabs as a form: through the field kit, or on a phone with
     bottom-sheet pickers through CRM's own controls (see PhoneFieldLayout). -->
<template>
  <PhoneFieldLayout
    v-if="usesSheet"
    v-model:tabName="tabName"
    v-bind="$props"
  />
  <CrmFormLayout
    v-else
    v-model:tab="tabName"
    :tabs="tabs"
    :doctype="doctype"
    :source="source"
    :preview="preview"
    :flat="flat"
  />
</template>

<script setup>
import PhoneFieldLayout from '@/components/FieldLayout/PhoneFieldLayout.vue'
import CrmFormLayout from '@/fieldKit/CrmFormLayout.vue'
import { useFormSource } from '@/fieldKit/formSource'
import { usePhonePickers } from '@/composables/phone'

const props = defineProps({
  tabs: { type: Array, default: () => [] },
  data: { type: Object, default: () => ({}) },
  doctype: { type: String, default: 'CRM Lead' },
  docname: { type: String, default: '' },
  isGridRow: { type: Boolean, default: false },
  preview: { type: Boolean, default: false },
  /** A dialog's own values and script properties, with no record behind them. */
  context: { type: Object, default: null },
  /** No card: the doctype's tabs are a full-width row, sections are split by lines only. */
  flat: { type: Boolean, default: false },
})

/** The shown tab's name, which a page keeps across remounts. */
const tabName = defineModel('tabName', { type: String, default: '' })

const usesSheet = usePhonePickers()
const source = useFormSource(props)
</script>
