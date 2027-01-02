<template>
  <div v-if="events.length" class="pt-4">
    <div
      v-for="(event, i) in events"
      :key="event.name"
      class="activity grid grid-cols-[30px_minmax(auto,_1fr)] gap-4 px-3 sm:px-10"
    >
      <div
        class="z-0 relative flex justify-center before:absolute before:left-[50%] before:-z-[1] before:top-0 before:border-l before:border-outline-elevation-2"
        :class="i != events.length - 1 ? 'before:h-full' : 'before:h-4'"
      >
        <div
          class="flex h-8 w-7 items-center justify-center bg-surface-base text-ink-gray-8"
        >
          <CalendarIcon class="h-4 w-4" />
        </div>
      </div>
      <div class="mb-5">
        <div
          class="mb-1 flex items-center justify-stretch gap-2 py-1 text-base"
        >
          <div
            v-if="event.booking_details"
            class="inline-flex items-center flex-wrap gap-1 text-ink-gray-5"
          >
            <Avatar :label="event.booking_details.name" size="md" />
            <span class="font-medium text-ink-gray-8 ml-1">
              {{ event.booking_details.name }}
            </span>
            <span>{{
              __('booked', null, 'Noah Kim booked Product demo')
            }}</span>
            <span class="font-medium text-ink-gray-8">
              {{ event.booking_details.page_title }}
            </span>
          </div>
          <div
            v-else
            class="inline-flex items-center flex-wrap gap-1 text-ink-gray-5"
          >
            <UserAvatar :user="ownerOf(event)" size="md" />
            <span class="font-medium text-ink-gray-8 ml-1">
              {{ getUserLabel(ownerOf(event)) }}
            </span>
            <span>{{ __('has created an event') }}</span>
          </div>
          <div class="ml-auto whitespace-nowrap">
            <TimelineTimestamp :date="event.creation" />
          </div>
        </div>
        <EventCard
          :event="event"
          :time="startEndTime(event.starts_on, event.ends_on, event.all_day)"
          :date="startDate(event.starts_on, undefined, event.all_day)"
          @click="showEvent(event)"
        />
      </div>
    </div>
  </div>
  <EmptyState
    v-else-if="loaded"
    inline
    :name="__('Events')"
    :title="__('No events yet')"
    :description="__('Meetings and calls you schedule show up here.')"
    :icon="CalendarIcon"
  >
    <template v-if="action" #actions>
      <Button
        variant="outline"
        :label="__(action.label)"
        iconLeft="lucide-plus"
        @click="action.run()"
      />
    </template>
  </EmptyState>
</template>
<script setup>
import EmptyState from '@/components/ListViews/EmptyState.vue'
import CalendarIcon from '@/components/Icons/CalendarIcon.vue'
import EventCard from '@/components/Activities/EventCard.vue'
import { showEventModal, activeEvent } from '@/composables/event'
import { useRecordEvents } from '@/composables/recordEvents'
import TimelineTimestamp from '@/components/Activities/TimelineTimestamp.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import { usersStore } from '@/stores/users'
import { Avatar, Button } from 'frappe-ui'

const { getUserLabel } = usersStore()

// the owner arrives as an email, and becomes an object once participants load
const ownerOf = (event) =>
  typeof event.owner === 'object' ? event.owner?.name : event.owner
const props = defineProps({
  doctype: { type: String, default: '' },
  docname: { type: String, default: '' },
  /** The tab's Schedule event, which the empty state offers. */
  action: { type: Object, default: null },
})

function showEvent(e = {}) {
  showEventModal.value = true
  activeEvent.value = e
}

const { events, loaded, startEndTime, startDate } = useRecordEvents({
  doctype: props.doctype,
  docname: props.docname,
})
</script>
