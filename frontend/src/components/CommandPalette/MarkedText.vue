<template>
  <template v-for="(part, index) in parts || markedParts(text)" :key="index">
    <mark
      v-if="part.marked"
      class="rounded-1 bg-surface-amber-2 text-ink-gray-8"
      v-text="part.text"
    />
    <template v-else>{{ part.text }}</template>
  </template>
</template>

<script setup>
import { markedParts } from '@/utils/markedText'

// `text` holds <mark> tags from the server; `parts` are `{ text, marked }` already split
defineProps({
  text: { type: String, default: '' },
  parts: { type: Array, default: null },
})
</script>
