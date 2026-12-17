<!-- A row about another record in a feed: "<user> created lead <title>" or "<user> converted the lead to this deal". -->
<template>
  <TimelineLine
    :author="activity.author?.fullname"
    :timestamp="activity.timestamp"
  >
    <template v-if="activity.type === 'record_created'">
      {{ __('created {0}', [recordNoun]) }}
      <RouterLink
        :to="getDoctypeRoute(record.doctype, record.name) || ''"
        class="text-ink-gray-8 hover:underline"
      >
        {{ recordTitle }}
      </RouterLink>
      <span v-if="recordTitle !== record.name" class="ms-1">
        {{ record.name }}
      </span>
    </template>
    <template v-else>
      {{
        __('converted the {0} to this {1}', [
          recordNoun,
          getDoctypeNoun(of.doctype).toLowerCase(),
        ])
      }}
    </template>
  </TimelineLine>
</template>

<script setup>
import TimelineLine from '@/components/GenericRecord/timeline/TimelineLine.vue'
import { useLinkTitles } from '@/data/linkTitles'
import { getDoctypeNoun, getDoctypeRoute } from '@/utils/doctypeRoutes'
import { computed } from 'vue'

const props = defineProps({
  activity: { type: Object, required: true },
  tab: { type: String, default: 'activity' },
})

// the other record, and the record whose feed this is
const { record, of } = props.activity.data
const recordNoun = getDoctypeNoun(record.doctype).toLowerCase()
// the feed's record's link titles, which its side panel loads too
const titles =
  props.activity.type === 'record_created'
    ? useLinkTitles(of.doctype, of.name)
    : null
const recordTitle = computed(
  () => titles?.data?.[`${record.doctype}::${record.name}`] || record.name,
)
</script>
