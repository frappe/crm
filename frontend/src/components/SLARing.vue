<template>
  <svg
    class="size-4 shrink-0"
    viewBox="0 0 16 16"
    role="img"
    :aria-label="__('{0}% of the time used', [percent])"
  >
    <circle
      cx="8"
      cy="8"
      :r="RADIUS"
      fill="none"
      style="stroke: var(--outline-gray-2)"
      stroke-width="2"
    />
    <circle
      cx="8"
      cy="8"
      :r="RADIUS"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      :stroke-dasharray="`${filled} ${CIRCUMFERENCE}`"
      transform="rotate(-90 8 8)"
    />
  </svg>
</template>
<script setup>
import { computed } from 'vue'

/** A 16px ring that fills clockwise as an SLA clock's time runs out. */
const props = defineProps({ fraction: { type: Number, required: true } })

const RADIUS = 6
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

const clamped = computed(() => Math.min(Math.max(props.fraction, 0), 1))
const percent = computed(() => Math.round(clamped.value * 100))
const filled = computed(() => clamped.value * CIRCUMFERENCE)
</script>
