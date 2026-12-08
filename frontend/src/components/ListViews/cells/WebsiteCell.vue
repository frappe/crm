<!-- A website in a list cell: the host, which opens the site, and the open icon at the end. -->
<template>
  <div
    v-if="value"
    class="flex w-full min-w-0 items-center gap-2 text-ink-gray-7"
  >
    <WebsiteLink :url="value" :label="website(value)" />
    <WebsiteLink :url="value" variant="icon" />
  </div>
</template>

<script setup>
import WebsiteLink from '@/components/ListViews/WebsiteLink.vue'
import { website } from '@/utils'

// as a list script's column component it gets `row` and `column` too
defineProps({
  value: { type: String, default: '' },
  row: { type: Object, default: null },
  column: { type: Object, default: null },
})
</script>
