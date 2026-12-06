<!-- An SLA event: the server's text, and how long a missed deadline is past due. -->
<template>
  <TimelineLine :timestamp="activity.timestamp">
    <span :class="sla.late ? 'text-ink-gray-8' : 'text-ink-gray-7'">
      {{ sla.text }}
    </span>
    <template v-if="missedBy" #suffix>
      <div class="flex h-6 shrink-0 items-center">
        <Badge
          :label="__('Missed by {0}', [missedBy])"
          theme="red"
          variant="subtle"
          size="sm"
        />
      </div>
    </template>
  </TimelineLine>
</template>

<script setup>
import TimelineLine from '@/components/GenericRecord/timeline/TimelineLine.vue'
import { shortDuration } from '@/utils/home'
import { Badge } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  activity: { type: Object, required: true },
  tab: { type: String, default: 'activity' },
})

const sla = computed(() => props.activity.data)
// only a passed deadline: a late response's text already says how late
const missedBy = computed(() =>
  sla.value.event === 'overdue' && sla.value.late_by != null
    ? shortDuration(sla.value.late_by)
    : '',
)
</script>
