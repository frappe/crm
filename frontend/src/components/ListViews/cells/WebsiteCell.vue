<!-- A website in a list cell: a globe and the host, which open the site. -->
<template>
  <button
    v-if="value"
    type="button"
    class="group flex max-w-full min-w-0 items-center gap-1.5 rounded-4 bg-transparent p-0 text-left text-base text-ink-gray-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-4 focus-visible:ring-offset-1"
    @click.stop.prevent="openWebsite(value)"
  >
    <span
      class="lucide-globe size-3.5 shrink-0 text-ink-gray-5"
      aria-hidden="true"
    />
    <span class="truncate group-hover:underline">{{ website(value) }}</span>
  </button>
</template>

<script setup>
import { openWebsite, website } from '@/utils'

// as a list script's column component it gets `row` and `column` too
defineProps({
  value: { type: String, default: '' },
  row: { type: Object, default: null },
  column: { type: Object, default: null },
})
</script>
