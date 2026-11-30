<template>
  <InvalidPage v-if="!doctype" />
  <RecordPage v-else :doctype="doctype" :name="name" />
</template>

<script setup>
import RecordPage from '@/components/GenericRecord/RecordPage.vue'
import InvalidPage from '@/pages/InvalidPage.vue'
import { getDoctypeFromSlug } from '@/utils/doctypeRoutes'

const props = defineProps({
  slug: { type: String, required: true },
  name: { type: String, required: true },
})

const doctype = getDoctypeFromSlug(props.slug)
</script>
