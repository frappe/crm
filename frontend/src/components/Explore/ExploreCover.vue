<template>
  <img
    v-if="!failed"
    :src="wikiFile(src)"
    alt=""
    loading="lazy"
    referrerpolicy="no-referrer"
    class="aspect-[2/1] w-full bg-surface-gray-1 object-cover object-top"
    @error="failed = true"
  />
</template>

<script setup>
import { ref } from 'vue'
import { wikiFile } from '@/utils/wikiMarkdown'

defineProps({
  src: { type: String, required: true },
})

const failed = ref(false)
</script>
