<template>
  <!-- a piece's first frame: its first row, a row per 40px more, the button row at the bottom -->
  <div
    class="piece-loading flex flex-col pt-4"
    :style="{ height: `${height}px` }"
    role="status"
    :aria-label="__('Loading')"
  >
    <div class="flex h-7 items-center">
      <Skeleton class="h-3.5 w-72 max-w-full rounded-4" />
    </div>
    <div v-for="row in extraRows" :key="row" class="flex h-10 items-center">
      <Skeleton
        class="h-3.5 max-w-full rounded-4"
        :class="row % 2 ? 'w-56' : 'w-80'"
      />
    </div>
    <div class="mt-auto">
      <Skeleton class="h-7 w-28 rounded-4" />
    </div>
  </div>
</template>

<script setup>
import { Skeleton } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({ height: { type: Number, default: 92 } })

// 92px is the line and the button row; each 40px over it is a row more
const extraRows = computed(() =>
  Math.max(0, Math.floor((props.height - 92) / 40)),
)
</script>

<style scoped>
.piece-loading > * {
  animation: piece-loading-in 200ms ease-out 300ms both;
}

@keyframes piece-loading-in {
  from {
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .piece-loading > * {
    animation-duration: 0s;
  }
}
</style>
