<template>
  <InvalidPage v-if="!doctype" />
  <ReplacedPage
    v-else-if="replacement"
    :replacement="replacement"
    :pageProps="{
      doctype,
      viewType: route.params.viewType || 'list',
      view: route.query.view || null,
      query: route.query,
    }"
    :standardRoute="getStandardPage(route)?.route"
  />
  <GenericList v-else :doctype="doctype" />
</template>

<script setup>
import GenericList from '@/pages/GenericList.vue'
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
})

const route = useRoute()
const doctype = props.doctype || getDoctypeFromSlug(props.slug)
// an app's page in place of the list page, every view type (views.json "list"), unless ?standard=1
const replacement = computed(() =>
  doctype && !isStandardRoute(route) ? getReplacement(doctype, 'list') : null,
)
</script>
