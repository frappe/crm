<!-- An app's page in place of a standard one (pageFiles/pages.js); its page file's `title` names the browser tab. With `standardRoute`, a right-click where the page has no menu of its own offers Open standard page. -->
<template>
  <StandardPageMenu :open="standardRoute && (() => router.push(standardRoute))">
    <component :is="replacement.component" v-bind="pageProps" />
  </StandardPageMenu>
</template>

<script setup>
import StandardPageMenu from '@/components/StandardPageMenu.vue'
import { useTabTitle } from '@/composables/tabTitle'
import { useRouter } from 'vue-router'

const props = defineProps({
  /** getReplacement's answer. */
  replacement: { type: Object, required: true },
  /** What the page gets: `{ doctype, name, query }` or `{ doctype, viewType, view, query }`. */
  pageProps: { type: Object, required: true },
  /** The standard page's route (getStandardPage), for the right-click menu. */
  standardRoute: { type: Object, default: null },
})

const router = useRouter()

useTabTitle(() => props.replacement.title)
</script>
