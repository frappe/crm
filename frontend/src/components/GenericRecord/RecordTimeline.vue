<template>
  <div class="flex h-full min-h-0 flex-1 flex-col">
    <!-- wider than a phone, the feed keeps to the Details form's column -->
    <TimelineContainer
      class="px-3 sm:px-5 sm:[&_.activity-timeline>div]:mx-auto sm:[&_.activity-timeline>div]:w-full sm:[&_.activity-timeline>div]:max-w-3xl"
    >
      <ActivityTimeline
        data-record-scroll
        class="pt-5"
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
          <EmptyState
            inline
            :name="__(label)"
            :title="emptyState.title"
            :description="emptyState.description"
            :icon="icon"
          >
            <template v-if="emptyState.action" #actions>
              <Button
                :label="emptyState.action.label"
                :iconLeft="icon"
                @click="emit('action', emptyState.action.key)"
              />
            </template>
          </EmptyState>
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
import EmptyState from '@/components/ListViews/EmptyState.vue'
import { Badge, Button } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  activities: { type: Array, required: true },
  loading: { type: Boolean, default: false },
  paginate: { type: Object, default: null },
  // the tab this feed fills: its value picks the empty state's words and action
  tab: { type: String, default: 'activity' },
  label: { type: String, default: 'Activity' },
  icon: { type: String, default: 'lucide-activity' },
  /** Room kept clear at the feed's foot for the page's composer band. */
  bottomInset: { type: Number, default: 0 },
})

const emit = defineEmits(['action'])

const emptyState = computed(
  () =>
    ({
      activity: {
        title: __('No activity yet'),
        description: __(
          'Changes, emails and comments on this record show up here.',
        ),
      },
      emails: {
        title: __('No emails yet'),
        description: __('Emails sent to or from this record show up here.'),
        action: { key: 'email', label: __('New email') },
      },
      comments: {
        title: __('No comments yet'),
        description: __('Comment to discuss this record with your team.'),
        action: { key: 'comment', label: __('Comment') },
      },
    })[props.tab] || {
      title: __('No {0} yet', [__(props.label)]),
    },
)
</script>
