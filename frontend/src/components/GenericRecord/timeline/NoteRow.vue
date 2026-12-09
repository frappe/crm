<!-- A note: its card in the Notes tab, one line elsewhere. Either opens the note. -->
<template>
  <div
    v-if="tab === 'notes'"
    class="w-full cursor-pointer rounded-5 border bg-surface-base p-3 hover:bg-surface-gray-1"
    @click="open"
  >
    <div class="text-base font-medium text-ink-gray-8">
      {{ note.title }}
    </div>
    <!-- eslint-disable vue/no-v-html -->
    <div
      class="prose-f mt-1 text-p-base text-ink-gray-7"
      v-html="sanitizeHTML(note.content)"
    />
    <!-- eslint-enable vue/no-v-html -->
  </div>
  <TimelineLine
    v-else
    :author="activity.author?.fullname"
    :timestamp="activity.timestamp"
  >
    {{ __('added a note') }}
    <button
      type="button"
      class="font-medium text-ink-gray-8 hover:underline"
      @click="open"
    >
      {{ note.title }}
    </button>
  </TimelineLine>
</template>

<script setup>
import TimelineLine from '@/components/GenericRecord/timeline/TimelineLine.vue'
import { sanitizeHTML } from '@/utils'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { computed } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  activity: { type: Object, required: true },
  tab: { type: String, default: 'activity' },
})

const router = useRouter()
const note = computed(() => props.activity.data)

// the note opens in its dialog, over the record; a save there reloads the timeline
function open() {
  router.push(getDoctypeRoute('FCRM Note', note.value.name))
}
</script>
