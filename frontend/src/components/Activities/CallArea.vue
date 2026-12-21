<template>
  <div>
    <div class="mb-1 flex items-center justify-stretch gap-2 py-1 text-base">
      <div class="inline-flex items-center flex-wrap gap-1 text-ink-gray-5">
        <Avatar
          :image="call._caller.image"
          :label="call._caller.label"
          size="md"
        />
        <span class="font-medium text-ink-gray-8 ml-1">
          {{ callerName }}
        </span>
        <span>{{
          call.type == 'Incoming'
            ? __('has reached out')
            : __('has made a call')
        }}</span>
      </div>
      <div class="ml-auto whitespace-nowrap">
        <TimelineTimestamp :date="call.creation" />
      </div>
    </div>
    <div
      class="flex flex-col gap-2 border cursor-pointer border-outline-elevation-2 rounded-5 bg-surface-elevation-1 px-3 py-2.5 text-ink-gray-9"
      @click="openRecordDialog(router, 'CRM Call Log', call)"
    >
      <div class="flex items-center justify-between">
        <div class="inline-flex gap-2 items-center text-base-medium">
          <div>
            {{
              call.type == 'Incoming' ? __('Inbound Call') : __('Outbound Call')
            }}
          </div>
        </div>
        <div>
          <MultipleAvatar
            :avatars="[
              {
                image: call._caller.image,
                label: call._caller.label,
                name: callerName,
              },
              {
                image: call._receiver.image,
                label: call._receiver.label,
                name: receiverName,
              },
            ]"
            size="sm"
          />
        </div>
      </div>
      <div class="flex items-center flex-wrap gap-2">
        <Badge :label="formatDate(call.creation, 'MMM D, dddd')">
          <template #prefix>
            <CalendarIcon class="size-3" />
          </template>
        </Badge>
        <Badge v-if="call.status == 'Completed'" :label="call._duration">
          <template #prefix>
            <DurationIcon class="size-3" />
          </template>
        </Badge>
        <Badge
          v-if="call.recording_url"
          :label="call.show_recording ? __('Hide Recording') : __('Listen')"
          class="cursor-pointer"
          @click.stop="call.show_recording = !call.show_recording"
        >
          <template #prefix>
            <PlayIcon class="size-3" />
          </template>
        </Badge>
        <Badge
          :label="getCallStatusLabel(call.status, call.type)"
          :theme="statusColorMap[call.status]"
        />
      </div>
      <div
        v-if="call.show_recording && call.recording_url_path"
        class="flex flex-col items-center justify-between"
        @click.stop
      >
        <AudioPlayer :src="call.recording_url_path" />
      </div>
    </div>
  </div>
</template>
<script setup>
import PlayIcon from '@/components/Icons/PlayIcon.vue'
import CalendarIcon from '@/components/Icons/CalendarIcon.vue'
import DurationIcon from '@/components/Icons/DurationIcon.vue'
import MultipleAvatar from '@/components/MultipleAvatar.vue'
import AudioPlayer from '@/components/Activities/AudioPlayer.vue'
import TimelineTimestamp from '@/components/Activities/TimelineTimestamp.vue'
import {
  getCallPartyName,
  getCallStatusLabel,
  statusColorMap,
} from '@/utils/callLog.js'
import { formatDate } from '@/utils'
import { openRecordDialog } from '@/utils/recordDialogOpen'
import { Avatar, Badge } from 'frappe-ui'
import { computed, reactive } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  activity: { type: Object, default: () => ({}) },
})

const call = reactive(props.activity)
const router = useRouter()

const callerName = computed(() => getCallPartyName(call._caller, call.from))
const receiverName = computed(() => getCallPartyName(call._receiver, call.to))
</script>
