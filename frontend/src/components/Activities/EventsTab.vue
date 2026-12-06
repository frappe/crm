<!-- A record's Events tab: its calendar events, Schedule an event, and the event form either opens. -->
<template>
  <div class="flex flex-1 flex-col pt-4">
    <div class="flex justify-end px-4 pb-4 sm:px-10">
      <Button
        iconLeft="lucide-calendar-plus"
        :label="__('Schedule an event')"
        @click="showEvent()"
      />
    </div>
    <EventArea :doctype="doctype" :docname="docname" />
  </div>
  <EventModal
    v-if="showEventModal"
    v-model="showEventModal"
    :event="activeEvent"
    :doctype="doctype"
    :docname="docname"
  />
</template>

<script setup>
import EventArea from '@/components/Activities/EventArea.vue'
import EventModal from '@/components/Modals/EventModal.vue'
import { activeEvent, showEventModal } from '@/composables/event'
import { Button } from 'frappe-ui'

// the page also passes doc and tab
defineOptions({ inheritAttrs: false })

defineProps({
  doctype: { type: String, required: true },
  docname: { type: String, required: true },
})

function showEvent(event) {
  activeEvent.value = event
  showEventModal.value = true
}
</script>
