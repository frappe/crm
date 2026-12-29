<!-- A one-line timeline row, laid out as ActivityTimeline's log rows: author, text, then the time on the right. -->
<template>
  <div
    class="flex flex-1 items-start gap-1.5 ps-[13px] text-sm font-medium leading-6"
  >
    <span class="min-w-0 break-words text-ink-gray-5">
      <span v-if="author" class="text-ink-gray-8">{{ author }}</span>
      {{ ' ' }}<slot />
    </span>
    <slot name="suffix" />
    <div v-if="timestamp" class="ml-auto shrink-0 whitespace-nowrap">
      <TimelineTimestamp
        :date="timestamp"
        className="text-sm leading-6 text-ink-gray-5"
      />
    </div>
  </div>
</template>

<script setup>
import TimelineTimestamp from '@/components/Activities/TimelineTimestamp.vue'

defineProps({
  author: { type: String, default: '' },
  timestamp: { type: String, default: '' },
})
</script>
