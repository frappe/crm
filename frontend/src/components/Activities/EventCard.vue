<!-- One event in the Events tab: its subject, time and people, and whether a rep's booking link booked it. -->
<template>
  <div
    class="flex gap-2 border cursor-pointer border-outline-elevation-2 rounded-6 bg-surface-elevation-1 px-2.5 py-2.5 text-ink-gray-9"
  >
    <div
      class="flex w-[2px] rounded-6"
      :style="{ backgroundColor: event.color || '#30A66D' }"
    />
    <div class="flex-1 flex flex-col gap-1 text-base">
      <div
        class="flex items-center justify-between gap-2 font-medium text-ink-gray-7"
      >
        <div class="flex items-center gap-2">
          <span>{{ event.subject }}</span>
          <Badge
            v-if="event.from_invite"
            variant="subtle"
            theme="gray"
            :label="__('Booked from your link')"
          >
            <template #prefix><LucideLink class="size-3" /></template>
          </Badge>
        </div>
        <MultipleAvatar
          v-if="event.participants?.length > 1"
          :avatars="event.participants"
          size="sm"
        />
      </div>
      <div class="flex justify-between gap-2 items-center text-ink-gray-6">
        <div>{{ time }}</div>
        <div>{{ date }}</div>
      </div>
    </div>
  </div>
</template>

<script setup>
import MultipleAvatar from '@/components/MultipleAvatar.vue'
import { Badge } from 'frappe-ui'
import LucideLink from '~icons/lucide/link'

defineProps({
  event: { type: Object, required: true },
  time: { type: String, default: '' },
  date: { type: String, default: '' },
})
</script>
