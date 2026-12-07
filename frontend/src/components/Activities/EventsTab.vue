<!-- A record's Events tab: its calendar events, and the event form a row opens. Schedule event is a quick action. -->
<template>
  <div class="flex flex-1 flex-col pb-5">
    <EventArea :doctype="doctype" :docname="docname" :action="tab?.action" />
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

// the page also passes doc
defineOptions({ inheritAttrs: false })

defineProps({
  doctype: { type: String, required: true },
  docname: { type: String, required: true },
  tab: { type: Object, default: null },
})
</script>
