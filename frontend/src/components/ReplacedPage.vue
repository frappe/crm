<!-- An app's page in place of a standard one (pageFiles/pages.js); its page file's `title` names the browser tab. -->
<template>
  <component :is="replacement.component" v-bind="pageProps" />
</template>

<script setup>
import { useTabTitle } from '@/composables/tabTitle'

const props = defineProps({
  /** getReplacement's answer. */
  replacement: { type: Object, required: true },
  /** What the page gets: `{ doctype, name, query }` or `{ doctype, viewType, view, query }`. */
  pageProps: { type: Object, required: true },
})

useTabTitle(() => props.replacement.title)
</script>
