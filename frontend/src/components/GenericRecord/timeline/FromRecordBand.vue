<!-- The line over rows of another record: a band where they start, a small tag on a later run. -->
<template>
  <!-- the tag lines up with the rows' text, and the timeline's line runs on through it -->
  <div
    v-if="band.kind === 'tag'"
    class="relative flex pb-1 ps-[51px] before:absolute before:start-[14.5px] before:top-0 before:h-full before:border-s before:border-outline-elevation-2"
  >
    <Badge :label="recordNoun" theme="gray" variant="subtle" size="sm" />
  </div>
  <div
    v-else
    class="mb-4 flex items-center gap-2 rounded-6 bg-surface-gray-1 px-3 py-2 text-sm text-ink-gray-7"
  >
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
  </div>
</template>

<script setup>
import { useLinkTitles } from '@/data/linkTitles'
import { getDoctypeNoun, getDoctypeRoute } from '@/utils/doctypeRoutes'
import { Badge } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** { kind: from | tag, record: { doctype, name } } */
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
