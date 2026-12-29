<!-- An SLA event: the server's text, the time left to an open deadline, and how long a missed one is past due. -->
<template>
  <TimelineLine :timestamp="activity.timestamp">
    <span :class="sla.late ? 'text-ink-gray-8' : 'text-ink-gray-7'">
      {{ sla.text }}
    </span>
    <template v-if="badge" #suffix>
      <div class="flex h-6 shrink-0 items-center">
        <Badge
          :label="badge.label"
          :theme="badge.theme"
          variant="subtle"
          size="sm"
        />
      </div>
    </template>
  </TimelineLine>
</template>

<script setup>
import TimelineLine from '@/components/GenericRecord/timeline/TimelineLine.vue'
import { getSlaBadge } from '@/components/GenericRecord/timeline/slaBadge'
import { Badge } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  activity: { type: Object, required: true },
  tab: { type: String, default: 'activity' },
})

const sla = computed(() => props.activity.data)
const badge = computed(() => getSlaBadge(sla.value))
</script>
