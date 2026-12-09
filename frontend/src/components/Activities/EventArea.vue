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
          <div class="inline-flex items-center flex-wrap gap-1 text-ink-gray-5">
            <UserAvatar :user="ownerOf(event)" size="md" />
            <span class="font-medium text-ink-gray-8 ml-1">
              {{ getUser(ownerOf(event))?.full_name || ownerOf(event) }}
            </span>
            <span>{{ 'has created an event' }}</span>
          </div>
          <div class="ml-auto whitespace-nowrap">
            <TimelineTimestamp :date="event.creation" />
          </div>
        </div>
        <div
          class="flex gap-2 border cursor-pointer border-outline-elevation-2 rounded-6 bg-surface-elevation-1 px-2.5 py-2.5 text-ink-gray-9"
          @click="showEvent(event)"
        >
          <div
            class="flex w-[2px] rounded-6"
            :style="{ backgroundColor: event.color || '#30A66D' }"
          />
          <div class="flex-1 flex flex-col gap-1 text-base">
            <div
              class="flex items-center justify-between gap-2 font-medium text-ink-gray-7"
            >
              <div>{{ event.subject }}</div>
              <MultipleAvatar
                v-if="event.participants?.length > 1"
                :avatars="event.participants"
                size="sm"
              />
            </div>
            <div
              class="flex justify-between gap-2 items-center text-ink-gray-6"
            >
              <div>
                {{
                  startEndTime(event.starts_on, event.ends_on, event.all_day)
                }}
              </div>
              <div>
                {{ startDate(event.starts_on, undefined, event.all_day) }}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
  <EmptyState
    v-else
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
import MultipleAvatar from '@/components/MultipleAvatar.vue'
import { useEvent, showEventModal, activeEvent } from '@/composables/event'
import TimelineTimestamp from '@/components/Activities/TimelineTimestamp.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import { usersStore } from '@/stores/users'
import { Button } from 'frappe-ui'

const { getUser } = usersStore()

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

const { events, startEndTime, startDate } = useEvent({
  doctype: props.doctype,
  docname: props.docname,
})
</script>
