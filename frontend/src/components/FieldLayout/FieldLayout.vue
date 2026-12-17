<!-- CRM Fields Layout tabs as a form, through the field kit (see CrmFormLayout). -->
<template>
  <CrmFormLayout v-model:tab="tabName" v-bind="$props" />
</template>

<script setup>
import CrmFormLayout from '@/fieldKit/CrmFormLayout.vue'

defineProps({
  tabs: { type: Array, default: () => [] },
  data: { type: Object, default: () => ({}) },
  doctype: { type: String, default: 'CRM Lead' },
  docname: { type: String, default: '' },
  preview: { type: Boolean, default: false },
  /** A dialog's own values and script properties, with no record behind them. */
  context: { type: Object, default: null },
  /** A record's values drawn until the record loads, as the list row it was opened from. */
  placeholder: { type: Object, default: null },
  /** No card: the doctype's tabs are a full-width row, sections are split by lines only. */
  flat: { type: Boolean, default: false },
})

/** The shown tab's name, which a page keeps across remounts. */
const tabName = defineModel('tabName', { type: String, default: '' })
</script>
