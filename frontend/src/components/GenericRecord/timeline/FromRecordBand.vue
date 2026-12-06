<!-- The band over the rows of another record, such as a converted lead's rows on its deal. -->
<template>
  <div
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
import { computed } from 'vue'

const props = defineProps({
  /** { kind: from, record: { doctype, name } } */
  band: { type: Object, required: true },
  /** The record whose feed this is. */
  doctype: { type: String, required: true },
  name: { type: String, required: true },
})

const recordNoun = computed(() => getDoctypeNoun(props.band.record.doctype))
// the record's link titles, which its side panel loads too
const titles = useLinkTitles(props.doctype, props.name)
const recordTitle = computed(() => {
  const { doctype, name } = props.band.record
  return titles?.data?.[`${doctype}::${name}`] || name
})
</script>
