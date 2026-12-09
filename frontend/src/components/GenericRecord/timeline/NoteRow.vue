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
import { useDoctypeModal } from '@/composables/doctypeModal'
import { useNoteView } from '@/composables/noteView'
import { sanitizeHTML } from '@/utils'
import { computed } from 'vue'

const props = defineProps({
  activity: { type: Object, required: true },
  tab: { type: String, default: 'activity' },
})

const emit = defineEmits(['changed'])

const note = computed(() => props.activity.data)
const { openNote } = useNoteView()
const { showModal } = useDoctypeModal()

// as the old Lead and Deal pages: view the note, with Edit in its dialog
function open() {
  const { name } = note.value
  openNote(
    { name },
    {
      edit: () =>
        showModal({
          name,
          doctype: 'FCRM Note',
          title: 'Note',
          callbacks: { afterUpdate: () => emit('changed') },
        }),
    },
  )
}
</script>
