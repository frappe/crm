<template>
  <div class="flex h-full min-h-0 flex-col">
    <!-- wider than a phone, the feed and its composer keep to the Details form's column -->
    <TimelineContainer
      class="px-3 sm:px-5 sm:[&_.activity-timeline>div]:mx-auto sm:[&_.activity-timeline>div]:w-full sm:[&_.activity-timeline>div]:max-w-3xl"
    >
      <ActivityTimeline
        data-record-scroll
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
    <div
      v-if="composer"
      class="shrink-0 sm:[&>*]:mx-auto sm:[&>*]:w-full sm:[&>*]:max-w-3xl"
    >
      <CommunicationArea
        ref="communicationArea"
        v-model="doc"
        v-model:reload="sent"
        :doctype="doctype"
        :canEmail="canEmail"
      />
    </div>
  </div>
</template>

<script setup>
import CommunicationArea from '@/components/CommunicationArea.vue'
import {
  ActivityTimeline,
  TimelineContainer,
} from '@framework/ui/components/ActivityTimeline'
import { Badge } from 'frappe-ui'
import { ref, watch } from 'vue'

defineProps({
  doctype: { type: String, required: true },
  activities: { type: Array, required: true },
  loading: { type: Boolean, default: false },
  paginate: { type: Object, default: null },
  composer: { type: Boolean, default: false },
  canEmail: { type: Boolean, default: false },
  emptyLabel: { type: String, default: 'Activity' },
})

const emit = defineEmits(['reload'])

const doc = defineModel('doc', { type: Object, required: true })
const sent = ref(false)
const communicationArea = ref(null)

// CommunicationArea raises `reload` once a comment or email is saved
watch(sent, (value) => {
  if (!value) return
  sent.value = false
  emit('reload')
})

// 'email' or 'comment' from the page's quick actions: opened once this tab
// has mounted, then cleared
const composerRequest = defineModel('composerRequest', {
  type: String,
  default: null,
})
watch(
  () => composerRequest.value && communicationArea.value,
  (area) => {
    if (!area) return
    if (composerRequest.value === 'email') area.openEmailBox()
    else area.openCommentBox()
    composerRequest.value = null
  },
  { immediate: true, flush: 'post' },
)
</script>
