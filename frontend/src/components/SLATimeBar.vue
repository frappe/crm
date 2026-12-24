<template>
  <div class="flex flex-col gap-2">
    <div
      class="h-1.5 overflow-hidden rounded-full bg-surface-gray-2"
      role="progressbar"
      :aria-label="sla.timeText"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="Math.round(sla.clock.fraction * 100)"
    >
      <div
        class="h-full rounded-full"
        :class="sla.tone.bar"
        :style="{ width: `${sla.clock.fraction * 100}%` }"
      />
    </div>
    <div class="flex justify-between gap-3 text-base text-ink-gray-5">
      <span class="truncate">{{ sla.startText }}</span>
      <Tooltip :text="sla.endTooltip" :disabled="!sla.endTooltip">
        <span class="truncate">{{ sla.endText }}</span>
      </Tooltip>
    </div>
  </div>
</template>
<script setup>
import { Tooltip } from 'frappe-ui'

/** The SLA bar from the clock's start to its deadline, with the cause and the deadline below. */
defineProps({ sla: { type: Object, required: true } })
</script>
