<template>
  <InvalidPage v-if="!doctype" />
  <RecordPage v-else :doctype="doctype" :name="name" />
</template>

<script setup>
import RecordPage from '@/components/GenericRecord/RecordPage.vue'
import InvalidPage from '@/pages/InvalidPage.vue'
import { getDoctypeFromSlug } from '@/utils/doctypeRoutes'

const props = defineProps({
  // a generic route names the doctype by its slug; a moved built-in page's route by name
  slug: { type: String, default: null },
  doctype: { type: String, default: null },
  name: { type: String, required: true },
})

const doctype = props.doctype || getDoctypeFromSlug(props.slug)
</script>
