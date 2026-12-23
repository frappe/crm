<!-- The Inbox pane's Calls tab: the record's calls, oldest first, with no heading (the tab holds the count), a row each on the pane's own surface. A folded row is one line, what happened, "Missed call", then "rang Ana Silva" (on a deal "Mark Lee rang Ana Silva") and when, a missed call with Call back; a click opens a call with a recording or a note in place (the player and the note). A missed call without a note opens nothing. The ⋯ and right-click offer Call back, Add a note (Edit note), Create a task, Copy number and Open the call log; the note opens in an editor under the row. An Unmatched sender's calls have no record, so no note or task. On a phone a row is two lines, and a long-press on a call's head opens its menu. -->
<template>
  <ScrollArea class="min-h-0 flex-1">
    <!-- what heads the cards and scrolls with them -->
    <slot name="top" />
    <div
      ref="cards"
      class="flex w-full flex-col pb-5 pt-4"
      :class="isPhone ? 'px-4' : 'px-5'"
    >
      <template v-for="(row, i) in rows" :key="row.name">
        <!-- between calls, from the kinds on, as between a thread's emails -->
        <div
          v-if="i"
          class="ml-9 border-t border-outline-gray-1"
          aria-hidden="true"
        />
        <ActionContextMenu
          :open="pressed === row.name"
          :groups="row.menu"
          :title="__('Call')"
          @update:open="(open) => (pressed = open ? row.name : null)"
        >
          <div class="w-full min-w-0">
            <div
              class="flex items-center gap-3 rounded-[10px]"
              :class="[
                isPhone
                  ? 'w-full py-2.5'
                  : '-mx-2 h-10 w-[calc(100%+1rem)] px-2',
                row.canOpen && 'cursor-pointer',
                row.canOpen && !row.isOpen && 'hover:bg-surface-gray-1',
              ]"
              :role="row.canOpen ? 'button' : null"
              :tabindex="row.canOpen ? 0 : null"
              :aria-expanded="row.canOpen ? row.isOpen : null"
              :data-call-head="row.name"
              @click="toggle(row)"
              @keydown.enter.self="toggle(row)"
            >
              <span
                class="flex size-6 shrink-0 items-center justify-center rounded-full"
                :class="[row.circle, { 'self-start': isPhone }]"
                aria-hidden="true"
              >
                <span class="size-3.5" :class="row.icon" />
              </span>
              <!-- one line; on a phone what our user did goes under the kind and the time -->
              <div
                class="flex min-w-0 flex-1"
                :class="isPhone ? 'flex-col gap-0.5' : 'items-center gap-3'"
              >
                <div
                  class="flex h-5 shrink-0 items-center gap-2"
                  :class="{ 'w-32': !row.isOpen && !isPhone }"
                >
                  <span
                    class="min-w-0 truncate text-ink-gray-9"
                    :class="row.isOpen ? 'text-base-medium' : 'text-base'"
                  >
                    {{ row.kind }}
                  </span>
                  <span
                    v-if="isPhone"
                    class="ml-auto shrink-0 text-xs text-ink-gray-5"
                  >
                    {{ row.isOpen ? row.shortTime : row.time }}
                  </span>
                </div>
                <span
                  v-if="row.detail || !isPhone"
                  class="min-w-0 truncate text-base"
                  :class="[
                    row.isOpen ? 'text-ink-gray-5' : 'text-ink-gray-6',
                    { 'flex-1': !isPhone },
                  ]"
                >
                  {{ row.detail }}
                </span>
              </div>
              <Button
                v-if="!row.isOpen && row.isMissed && row.callBack"
                variant="ghost"
                :icon="isPhone ? 'lucide-phone' : undefined"
                :iconLeft="isPhone ? undefined : 'lucide-phone'"
                :label="__('Call back')"
                @click.stop="row.callBack"
              />
              <Tooltip v-if="!isPhone" :text="row.fullTime">
                <span
                  class="shrink-0 text-right text-xs text-ink-gray-5"
                  :class="{ 'min-w-15': !row.isOpen }"
                >
                  {{ row.isOpen ? row.shortTime : row.time }}
                </span>
              </Tooltip>
              <div
                v-if="row.isOpen"
                class="flex shrink-0 items-center gap-1"
                @click.stop
              >
                <Button
                  v-if="row.callBack"
                  variant="ghost"
                  icon="lucide-phone"
                  :label="__('Call back')"
                  :tooltip="__('Call back')"
                  @click="row.callBack"
                />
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
            <SmoothHeight :open="row.isOpen" :follow="row.isEditing">
              <div
                class="flex flex-col gap-3 pb-5"
                :class="isPhone ? 'pt-0.5' : 'pt-1.5'"
              >
                <AudioPlayer
                  v-if="row.call.recording_url_path"
                  :src="row.call.recording_url_path"
                />
                <InboxCallNote
                  v-if="row.isEditing"
                  :callName="row.name"
                  :note="row.note"
                  @saved="(note) => onSaved(row.name, note)"
                  @close="editing.delete(row.name)"
                />
                <!-- eslint-disable vue/no-v-html -->
                <div
                  v-else-if="row.note"
                  class="prose-f text-p-base text-ink-gray-8"
                  v-html="sanitizeHTML(row.note.content)"
                />
                <!-- eslint-enable vue/no-v-html -->
              </div>
            </SmoothHeight>
          </div>
        </ActionContextMenu>
      </template>
    </div>
  </ScrollArea>
</template>

<script setup>
import InboxCallNote from '@/components/Inbox/InboxCallNote.vue'
import AudioPlayer from '@/components/Activities/AudioPlayer.vue'
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { menuOptions } from '@/components/ContextMenu/actionMenu'
import { afterMenuCloses } from '@/components/GenericRecord/customize/menuFocus'
import DropdownSheet from '@/components/DropdownSheet.vue'
import SmoothHeight from '@/components/SmoothHeight.vue'
import { isPhone } from '@/composables/phone'
import { callEnabled } from '@/composables/telephony'
import { useHeightsAtOnce } from '@/composables/smoothHeight'
import { useLongPress } from '@/composables/useLongPress'
import { openActivityForm } from '@/data/recordActivities'
import { globalStore } from '@/stores/global'
import { copyToClipboard, sanitizeHTML } from '@/utils'
import {
  fullDateTime,
  getCallLines,
  inboxTime,
  shortDateTime,
} from '@/utils/inbox'
import { openRecordDialog } from '@/utils/recordDialogOpen'
import { Button, ScrollArea, Tooltip } from 'frappe-ui'
import { computed, reactive, ref, useTemplateRef, watch } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  /** The record's call rows. */
  calls: { type: Array, required: true },
  /** The record's note rows, where a call's note is. */
  notes: { type: Array, default: () => [] },
  /** The record, `{ doctype, name }`, a task is made for; none for an Unmatched sender's calls. */
  record: { type: Object, default: null },
})

/** `changed`: a call's note was saved. */
const emit = defineEmits(['changed'])

const router = useRouter()
const { makeCall } = globalStore()

// calls the user opened, until the item closes, and those with the note editor open
const opened = reactive(new Set())
const editing = reactive(new Set())
const drawAtOnce = useHeightsAtOnce()
// a note just saved, shown until the reloaded rows bring it (a reload that started earlier does not)
const savedNotes = reactive(new Map())
watch(
  () => props.notes,
  (notes) => {
    for (const [call, saved] of savedNotes) {
      const row = notes.find((row) => row.data?.name === saved.name)
      if (row?.data.content === saved.content) savedNotes.delete(call)
    }
  },
)

function toggle({ name, canOpen, isOpen, isEditing }) {
  if (!canOpen || isEditing) return
  if (isOpen) opened.delete(name)
  else opened.add(name)
}

function onSaved(name, note) {
  savedNotes.set(name, note)
  emit('changed')
}

// the call whose menu a phone's long-press opened
const pressed = ref(null)
useLongPress(useTemplateRef('cards'), (event) => {
  const name = event.target.closest?.('[data-call-head]')?.dataset.callHead
  if (name && isPhone.value) pressed.value = name
})

const rows = computed(() =>
  [...props.calls]
    .sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''))
    .map((activity) => toRow(activity)),
)

function toRow(activity) {
  const call = activity.data
  const timestamp = activity.timestamp || call.creation
  const note =
    savedNotes.get(call.name) ||
    props.notes.find((row) => row.data?.name === call.note)?.data
  const isMissed = call.type === 'Incoming' && call.status === 'No Answer'
  const canOpen = Boolean(call.recording_url_path || note)
  const isEditing = editing.has(call.name)
  const number = callNumber(call)
  return {
    call,
    note,
    name: call.name,
    ...callLook(call),
    ...getCallLines(call, props.record?.doctype),
    isMissed,
    time: inboxTime(timestamp),
    shortTime: shortDateTime(timestamp),
    fullTime: fullDateTime(timestamp),
    canOpen,
    isEditing,
    isOpen: isEditing || (canOpen && opened.has(call.name)),
    callBack: callEnabled.value && number ? () => makeCall(number) : null,
    menu: callMenu(call, note),
  }
}

// a missed call reads red; the rest gray, by direction
function callLook(call) {
  const isIncoming = call.type === 'Incoming'
  if (isIncoming && call.status === 'No Answer')
    return {
      icon: 'lucide-phone-missed',
      circle: 'bg-surface-red-1 text-ink-red-4',
    }
  return {
    icon: isIncoming ? 'lucide-phone-incoming' : 'lucide-phone-outgoing',
    circle: 'bg-surface-gray-2 text-ink-gray-6',
  }
}

// the customer's number
function callNumber(call) {
  return call.type === 'Incoming' ? call.from : call.to
}

function callMenu(call, note) {
  const number = callNumber(call)
  return [
    {
      items: [
        callEnabled.value &&
          number && {
            label: __('Call back'),
            icon: 'lucide-phone',
            onClick: () => makeCall(number),
          },
        props.record && {
          label: note ? __('Edit note') : __('Add a note'),
          icon: note ? 'lucide-notebook-pen' : 'lucide-notebook',
          // the editor takes the focus once the menu has given it back
          onClick: () =>
            afterMenuCloses(() => {
              opened.add(call.name)
              editing.add(call.name)
              // the editor takes the focus, and scrolls into view, at its full height
              drawAtOnce()
            }),
        },
        props.record && {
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
