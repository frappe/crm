<template>
  <div class="flex h-full min-h-0 flex-col">
    <!-- wider than a phone, the feed keeps to the Details form's column -->
    <TimelineContainer
      class="px-3 sm:px-5 sm:[&_.activity-timeline>div]:mx-auto sm:[&_.activity-timeline>div]:w-full sm:[&_.activity-timeline>div]:max-w-3xl"
    >
      <ActivityTimeline
        data-record-scroll
        :style="bottomInset ? { paddingBottom: `${bottomInset}px` } : null"
        :activities="activities"
        :loading="loading"
        :paginate="paginate"
      >
        <template #item-note="{ activity }">
          <div class="rounded-5 border bg-surface-base p-3">
            <div class="text-base font-medium text-ink-gray-8">
              {{ activity.data.title }}
            </div>
            <div
              class="prose-f mt-1 text-p-base text-ink-gray-7"
              v-html="activity.data.content"
            />
          </div>
        </template>
        <template #item-task="{ activity }">
          <div
            class="flex items-center gap-2 rounded-5 border bg-surface-base p-3"
          >
            <span class="text-base text-ink-gray-8">
              {{ activity.data.title }}
            </span>
            <Badge
              v-if="activity.data.status"
              :label="__(activity.data.status)"
              theme="gray"
              variant="subtle"
            />
          </div>
        </template>
        <template #empty>
          <EmptyState :name="__(emptyLabel)" />
        </template>
      </ActivityTimeline>
    </TimelineContainer>
  </div>
</template>

<script setup>
import {
  ActivityTimeline,
  TimelineContainer,
} from '@framework/ui/components/ActivityTimeline'
import { Badge } from 'frappe-ui'

defineProps({
  activities: { type: Array, required: true },
  loading: { type: Boolean, default: false },
  paginate: { type: Object, default: null },
  emptyLabel: { type: String, default: 'Activity' },
  /** Room kept clear at the feed's foot for the page's composer band. */
  bottomInset: { type: Number, default: 0 },
})
</script>
