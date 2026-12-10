<!-- Wraps list rows, keeping their layout: a touch long-press on one emits `press` with its name (a touch screen's way to tick it). -->
<template>
  <div ref="area" class="contents">
    <slot />
  </div>
</template>

<script setup>
import { useLongPress } from '@/composables/useLongPress'
import { rowNameAt } from '@/utils/genericListKeys'
import { ref } from 'vue'

const emit = defineEmits(['press'])

const area = ref(null)
useLongPress(area, (event) => {
  const name = rowNameAt(event.target)
  if (name) emit('press', name)
})
</script>
