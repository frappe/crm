<!-- A task's card, with its status. -->
<template>
  <div
    class="flex w-full items-center gap-2 rounded-5 border bg-surface-base p-3"
  >
    <span class="text-base text-ink-gray-8">{{ activity.data.title }}</span>
    <Badge
      v-if="activity.data.status"
      :label="__(activity.data.status)"
      theme="gray"
      variant="subtle"
    />
  </div>
</template>

<script setup>
import { Badge } from 'frappe-ui'

defineProps({
  activity: { type: Object, required: true },
  tab: { type: String, default: 'activity' },
})
</script>
