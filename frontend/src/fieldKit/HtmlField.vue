<!-- CRM's HTML fieldtype: `options` is a template filled from the record (utils/htmlTemplate.js);
     a script's own HTML shows as it is. -->
<template>
  <HtmlControl :html="html ?? interpolateTemplate(field.options || '', doc)" />
</template>

<script setup>
import HtmlControl from '@/components/Controls/HtmlControl.vue'
import { interpolateTemplate } from '@/utils'
import { DocKey } from '@framework/ui/fields'
import { computed, inject } from 'vue'

defineProps({
  field: { type: Object, required: true },
  html: { type: String, default: undefined },
})

const record = inject(DocKey, null)
const doc = computed(() => record?.value || {})
</script>
