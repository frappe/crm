<template>
  <InvalidPage v-if="!doctype" />
  <ReplacedPage
    v-else-if="replacement"
    :replacement="replacement"
    :pageProps="{ doctype, name, query: route.query }"
    :standardRoute="getStandardPage(route)?.route"
  />
  <RecordPage v-else :doctype="doctype" :name="name" />
</template>

<script setup>
import RecordPage from '@/components/GenericRecord/RecordPage.vue'
import ReplacedPage from '@/components/ReplacedPage.vue'
import InvalidPage from '@/pages/InvalidPage.vue'
import { getReplacement, isStandardRoute } from '@/pageFiles/pages'
import { getStandardPage } from '@/pageFiles/standardPage'
import { getDoctypeFromSlug } from '@/utils/doctypeRoutes'
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const props = defineProps({
  // a generic route names the doctype by its slug; a moved built-in page's route by name
  slug: { type: String, default: null },
  doctype: { type: String, default: null },
  name: { type: String, required: true },
})

const route = useRoute()
const doctype = props.doctype || getDoctypeFromSlug(props.slug)
// an app's page in place of the record page (views.json "record"), unless ?standard=1
const replacement = computed(() =>
  doctype && !isStandardRoute(route) ? getReplacement(doctype, 'record') : null,
)
</script>
