<!-- The line over rows of another record: where they start, where the record's own rows take over, or a small tag on a later run. -->
<template>
  <div v-if="band.kind === 'tag'" class="mb-1 flex ps-[38px]">
    <Badge :label="recordNoun" theme="gray" variant="subtle" size="sm" />
  </div>
  <div
    v-else
    class="mb-4 flex items-center gap-2 rounded-6 bg-surface-gray-1 px-3 py-2 text-sm text-ink-gray-7"
  >
    <template v-if="band.kind === 'from'">
      <span
        class="lucide-user size-4 shrink-0 text-ink-gray-5"
        aria-hidden="true"
      />
      <span class="min-w-0 truncate">
        {{ __('From {0}', [recordNoun.toLowerCase()]) }} ·
        <RouterLink
          :to="getDoctypeRoute(band.record.doctype, band.record.name) || ''"
          class="font-medium text-ink-gray-8 hover:underline"
        >
          {{ recordTitle }}
        </RouterLink>
        <span
          v-if="recordTitle !== band.record.name"
          class="ms-1.5 text-ink-gray-5"
        >
          {{ band.record.name }}
        </span>
      </span>
    </template>
    <template v-else>
      <span
        class="lucide-zap size-4 shrink-0 text-ink-gray-5"
        aria-hidden="true"
      />
      <span class="min-w-0 truncate">
        <span class="font-medium text-ink-gray-8">{{
          band.created.author?.fullname
        }}</span>
        {{
          __('converted the {0} to this {1}', [
            recordNoun.toLowerCase(),
            getDoctypeNoun(doctype).toLowerCase(),
          ])
        }}
      </span>
      <div class="ml-auto shrink-0 whitespace-nowrap">
        <TimelineTimestamp :date="band.created.timestamp" />
      </div>
    </template>
  </div>
</template>

<script setup>
import TimelineTimestamp from '@/components/Activities/TimelineTimestamp.vue'
import { useLinkTitles } from '@/data/linkTitles'
import { getDoctypeNoun, getDoctypeRoute } from '@/utils/doctypeRoutes'
import { Badge } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** { kind: from | converted | tag, record: { doctype, name }, created } */
  band: { type: Object, required: true },
  /** The record whose feed this is. */
  doctype: { type: String, required: true },
  name: { type: String, required: true },
})

const recordNoun = computed(() => getDoctypeNoun(props.band.record.doctype))
// the record's link titles, which its side panel loads too
const titles =
  props.band.kind === 'from' ? useLinkTitles(props.doctype, props.name) : null
const recordTitle = computed(() => {
  const { doctype, name } = props.band.record
  return titles?.data?.[`${doctype}::${name}`] || name
})
</script>
