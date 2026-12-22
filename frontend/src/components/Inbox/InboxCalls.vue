<!-- The Inbox pane's Calls tab: the record's calls, oldest first, with no heading (the tab holds the count), as Suite Mail-style cards. A folded card is two lines, who called (our user on an outgoing call) and what happened, "Missed call · rang Ana Silva", a missed call with Call back; a click opens a call with a recording or a note in place (the player and the note). A missed call without a note opens nothing. The ⋯ and right-click offer Call back, Add a note (Edit note), Create a task, Copy number and Open the call log; the note opens in an editor on the card. An Unmatched sender's calls have no record, so no note or task. A name shows its person's card on hover; an unknown number shows none. On a phone a long-press on a card's head opens its menu. -->
<template>
  <ScrollArea class="min-h-0 flex-1">
    <!-- what heads the cards and scrolls with them -->
    <slot name="top" />
    <div
      ref="cards"
      class="flex w-full flex-col gap-2 py-5"
      :class="isPhone ? 'px-3' : 'px-5'"
    >
      <ActionContextMenu
        v-for="row in rows"
        :key="row.name"
        :open="pressed === row.name"
        :groups="row.menu"
        :title="__('Call')"
        @update:open="(open) => (pressed = open ? row.name : null)"
      >
        <div
          class="w-full min-w-0 rounded-6 border border-outline-gray-2 px-4 py-3"
          :class="{
            'cursor-pointer hover:bg-surface-gray-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-outline-gray-3':
              row.canOpen && !row.isOpen,
          }"
          :role="row.canOpen && !row.isOpen ? 'button' : null"
          :tabindex="row.canOpen && !row.isOpen ? 0 : null"
          @click="row.canOpen && !row.isOpen && opened.add(row.name)"
          @keydown.enter.self="row.canOpen && opened.add(row.name)"
        >
          <div v-if="!row.isOpen" class="flex gap-3" :data-call-head="row.name">
            <span
              class="flex size-6 shrink-0 items-center justify-center rounded-full"
              :class="row.circle"
              aria-hidden="true"
            >
              <span class="size-3.5" :class="row.icon" />
            </span>
            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <div class="flex h-6 items-center gap-2">
                <span
                  class="min-w-0 flex-1 truncate text-md-semibold text-ink-gray-9"
                >
                  <PersonHoverCard
                    v-if="row.who.user || row.who.isKnown"
                    :user="row.who.user"
                    :person="row.who"
                  >
                    {{ row.who.label }}
                  </PersonHoverCard>
                  <template v-else>{{ row.who.label }}</template>
                </span>
                <Tooltip :text="row.fullTime">
                  <span class="shrink-0 text-xs text-ink-gray-5">
                    {{ row.time }}
                  </span>
                </Tooltip>
              </div>
              <div class="flex h-5 items-center gap-2">
                <span class="min-w-0 flex-1 truncate text-base text-ink-gray-7">
                  {{ row.line }}
                </span>
                <Button
                  v-if="row.isMissed && row.callBack"
                  variant="ghost"
                  size="xs"
                  class="-my-0.5"
                  icon="lucide-phone"
                  :label="__('Call back')"
                  :tooltip="__('Call back')"
                  @click.stop="row.callBack"
                />
              </div>
            </div>
          </div>

          <template v-else>
            <div
              class="flex cursor-pointer items-start gap-3 pb-4"
              :data-call-head="row.name"
              @click="!row.isEditing && opened.delete(row.name)"
            >
              <span
                class="flex size-10 shrink-0 items-center justify-center rounded-full"
                :class="row.circle"
                aria-hidden="true"
              >
                <span class="size-5" :class="row.icon" />
              </span>
              <div class="min-w-0 flex-1">
                <div class="flex h-6 items-center">
                  <span
                    class="min-w-0 truncate text-md-semibold text-ink-gray-9"
                  >
                    <PersonHoverCard
                      v-if="row.who.user || row.who.isKnown"
                      :user="row.who.user"
                      :person="row.who"
                    >
                      {{ row.who.label }}
                    </PersonHoverCard>
                    <template v-else>{{ row.who.label }}</template>
                  </span>
                </div>
                <div class="flex h-5 items-center text-sm text-ink-gray-5">
                  <span class="truncate">{{ row.line }}</span>
                </div>
                <div class="mt-1 text-xs text-ink-gray-5">
                  {{ row.fullTime }}
                </div>
              </div>
              <div class="flex h-6 shrink-0 items-center gap-1" @click.stop>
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
            <div class="flex flex-col gap-3">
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
          </template>
        </div>
      </ActionContextMenu>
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
import { isPhone } from '@/composables/phone'
import { callEnabled } from '@/composables/telephony'
import { useLongPress } from '@/composables/useLongPress'
import { openActivityForm } from '@/data/recordActivities'
import { globalStore } from '@/stores/global'
import { copyToClipboard, sanitizeHTML } from '@/utils'
import PersonHoverCard from '@/components/Inbox/PersonHoverCard.vue'
import { fullDateTime, getCallLines, inboxTime } from '@/utils/inbox'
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
    ...getCallLines(call),
    isMissed,
    time: inboxTime(timestamp),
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
