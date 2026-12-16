<!-- The Inbox pane's Calls tab: "N calls" over the record's calls, oldest first, as Suite Mail-style cards. A folded card is one line; a click opens a call with a recording or a note in place (the player and the note). A missed call opens nothing. The ⋯ and right-click offer Call back, Create a task, Copy number and Open the call log. -->
<template>
  <ScrollArea class="min-h-0 flex-1">
    <div class="mx-auto flex w-full max-w-3xl flex-col gap-2 px-5 py-5">
      <h3 class="pb-2 text-xl font-semibold leading-7 text-ink-gray-8">
        {{
          calls.length === 1 ? __('1 call') : __('{0} calls', [calls.length])
        }}
      </h3>
      <ActionContextMenu
        v-for="row in rows"
        :key="row.name"
        :groups="row.menu"
        :title="__('Call')"
      >
        <div
          class="w-full min-w-0 rounded-xl border border-outline-gray-2 px-4 py-3"
          :class="{
            'cursor-pointer hover:bg-surface-gray-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-outline-gray-3':
              row.canOpen && !row.isOpen,
          }"
          :role="row.canOpen && !row.isOpen ? 'button' : null"
          :tabindex="row.canOpen && !row.isOpen ? 0 : null"
          @click="row.canOpen && !row.isOpen && opened.add(row.name)"
          @keydown.enter.self="row.canOpen && opened.add(row.name)"
        >
          <div v-if="!row.isOpen" class="flex h-6 items-center gap-3">
            <span
              class="flex size-6 shrink-0 items-center justify-center rounded-full"
              :class="row.circle"
              aria-hidden="true"
            >
              <span class="size-3.5" :class="row.icon" />
            </span>
            <span
              class="shrink-0 text-[15px] font-semibold leading-5 text-ink-gray-9"
            >
              {{ row.label }}
            </span>
            <span class="min-w-0 flex-1 truncate text-base text-ink-gray-7">
              {{ row.detail }}
            </span>
            <Tooltip :text="row.fullTime">
              <span class="shrink-0 text-xs text-ink-gray-5">{{
                row.time
              }}</span>
            </Tooltip>
          </div>

          <template v-else>
            <div
              class="flex cursor-pointer items-start gap-3 pb-4"
              @click="opened.delete(row.name)"
            >
              <span
                class="flex size-10 shrink-0 items-center justify-center rounded-full"
                :class="row.circle"
                aria-hidden="true"
              >
                <span class="size-5" :class="row.icon" />
              </span>
              <div class="min-w-0 flex-1">
                <div class="flex h-6 items-center gap-1.5">
                  <span
                    class="text-[15px] font-semibold leading-5 text-ink-gray-9"
                  >
                    {{ row.label }}
                  </span>
                  <span v-if="row.duration" class="text-sm text-ink-gray-5">
                    {{ row.duration }}
                  </span>
                </div>
                <div class="truncate text-sm text-ink-gray-5">
                  {{ row.parties }}
                </div>
                <div class="mt-1 text-xs text-ink-gray-5">
                  {{ row.fullTime }}
                </div>
              </div>
              <div class="flex h-6 shrink-0 items-center" @click.stop>
                <DropdownSheet
                  :options="menuOptions(row.menu)"
                  :title="__('Call')"
                  align="end"
                >
                  <Button
                    variant="ghost"
                    icon="lucide-ellipsis"
                    :label="__('Call actions')"
                    :tooltip="__('More')"
                  />
                </DropdownSheet>
              </div>
            </div>
            <div class="flex flex-col gap-3">
              <AudioPlayer
                v-if="row.call.recording_url_path"
                :src="row.call.recording_url_path"
              />
              <!-- eslint-disable vue/no-v-html -->
              <div
                v-if="row.note"
                class="prose-f text-base leading-[22px] text-ink-gray-8"
                v-html="sanitizeHTML(row.note.content)"
              />
              <!-- eslint-enable vue/no-v-html -->
            </div>
          </template>
        </div>
      </ActionContextMenu>
    </div>
  </ScrollArea>
</template>

<script setup>
import AudioPlayer from '@/components/Activities/AudioPlayer.vue'
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { menuOptions } from '@/components/ContextMenu/actionMenu'
import DropdownSheet from '@/components/DropdownSheet.vue'
import { callEnabled } from '@/composables/telephony'
import { openActivityForm } from '@/data/recordActivities'
import { globalStore } from '@/stores/global'
import { copyToClipboard, sanitizeHTML } from '@/utils'
import { inboxTime } from '@/utils/inbox'
import { openRecordDialog } from '@/utils/recordDialogOpen'
import { Button, ScrollArea, Tooltip, dayjsLocal } from 'frappe-ui'
import { computed, reactive } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  /** The record's call rows. */
  calls: { type: Array, required: true },
  /** The record's note rows, where a call's note is. */
  notes: { type: Array, default: () => [] },
  /** The record, `{ doctype, name }`, a task is made for. */
  record: { type: Object, required: true },
})

const router = useRouter()
const { makeCall } = globalStore()

// calls the user opened, until the item closes
const opened = reactive(new Set())

const rows = computed(() =>
  [...props.calls]
    .sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''))
    .map((activity) => toRow(activity)),
)

function toRow(activity) {
  const call = activity.data
  const timestamp = activity.timestamp || call.creation
  const note = props.notes.find((row) => row.data?.name === call.note)?.data
  const isMissed = call.status === 'No Answer'
  const canOpen = !isMissed && Boolean(call.recording_url_path || note)
  return {
    call,
    note,
    name: call.name,
    ...callLook(call),
    detail: callDetail(call),
    duration: call.status === 'Completed' ? call._duration : '',
    parties: callParties(call),
    time: inboxTime(timestamp),
    fullTime: dayjsLocal(timestamp).format('ddd, MMM D, YYYY · h:mm A'),
    canOpen,
    isOpen: canOpen && opened.has(call.name),
    menu: callMenu(call),
  }
}

// a missed call reads red; the rest gray, by direction
function callLook(call) {
  const isIncoming = call.type === 'Incoming'
  if (isIncoming && call.status === 'No Answer')
    return {
      label: __('Missed call'),
      icon: 'lucide-phone-missed',
      circle: 'bg-surface-red-1 text-ink-red-4',
    }
  return {
    label: isIncoming ? __('Incoming call') : __('Outgoing call'),
    icon: isIncoming ? 'lucide-phone-incoming' : 'lucide-phone-outgoing',
    circle: 'bg-surface-gray-2 text-ink-gray-6',
  }
}

function callParties(call) {
  const [caller, receiver] = [call._caller?.label, call._receiver?.label]
  if (caller && receiver) return __('{0} called {1}', [caller, receiver])
  return caller || receiver || ''
}

// who picked up and how long it took
function callDetail(call) {
  if (call.status === 'No Answer') return __('No one picked up')
  if (call.status === 'Busy') return __('Declined')
  if (call.status !== 'Completed') return __(call.status)
  const picker = call._receiver?.label
  return [picker && __('{0} picked up', [picker]), call._duration]
    .filter(Boolean)
    .join(' · ')
}

function callMenu(call) {
  const number = call.type === 'Incoming' ? call.from : call.to
  return [
    {
      items: [
        callEnabled.value &&
          number && {
            label: __('Call back'),
            icon: 'lucide-phone',
            onClick: () => makeCall(number),
          },
        {
          label: __('Create a task'),
          icon: 'lucide-square-check',
          onClick: () =>
            openActivityForm('task', props.record.doctype, props.record.name),
        },
      ].filter(Boolean),
    },
    {
      items: [
        number && {
          label: __('Copy number'),
          icon: 'lucide-copy',
          onClick: () => copyToClipboard(number),
        },
        {
          label: __('Open the call log'),
          icon: 'lucide-external-link',
          onClick: () => openRecordDialog(router, 'CRM Call Log', call),
        },
      ].filter(Boolean),
    },
  ]
}
</script>
