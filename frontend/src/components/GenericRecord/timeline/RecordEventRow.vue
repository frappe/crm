<!-- A row about another record in a feed: "<user> converted the lead to this deal" or "<user> created this lead". -->
<template>
  <TimelineLine
    :author="activity.author?.fullname"
    :timestamp="activity.timestamp"
  >
    {{ text }}
  </TimelineLine>
</template>

<script setup>
import TimelineLine from '@/components/GenericRecord/timeline/TimelineLine.vue'
import { getDoctypeNoun } from '@/utils/doctypeRoutes'
import { computed } from 'vue'

const props = defineProps({
  activity: { type: Object, required: true },
  tab: { type: String, default: 'activity' },
})

const text = computed(() => {
  const { record, doctype } = props.activity.data
  const recordNoun = getDoctypeNoun(record.doctype).toLowerCase()
  if (props.activity.type === 'record_created') {
    return __('created this {0}', [recordNoun])
  }
  return __('converted the {0} to this {1}', [
    recordNoun,
    getDoctypeNoun(doctype).toLowerCase(),
  ])
})
</script>
