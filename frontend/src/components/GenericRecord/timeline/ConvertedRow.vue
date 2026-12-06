<!-- The record's "created" row on a feed that starts with another record's rows: "<user> converted the lead to this deal". -->
<template>
  <TimelineLine
    :author="activity.author?.fullname"
    :timestamp="activity.timestamp"
  >
    {{
      __('converted the {0} to this {1}', [
        getDoctypeNoun(activity.data.record.doctype).toLowerCase(),
        getDoctypeNoun(activity.data.doctype).toLowerCase(),
      ])
    }}
  </TimelineLine>
</template>

<script setup>
import TimelineLine from '@/components/GenericRecord/timeline/TimelineLine.vue'
import { getDoctypeNoun } from '@/utils/doctypeRoutes'

defineProps({
  activity: { type: Object, required: true },
  tab: { type: String, default: 'activity' },
})
</script>
