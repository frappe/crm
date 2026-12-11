<!-- The body of a call log's record dialog, and of its full page's Overview tab:
     who spoke to whom and for how long, the recording, and the lead or deal,
     notes and tasks of the call, as one list. The header gets the call's
     actions (callActions.js) through setHeader. Its data is get_call_log's
     (record.js `body.data`), else a list row's part of it. -->
<template>
  <div v-if="log" class="flex flex-col gap-5 pb-1 text-base">
    <div
      class="grid grid-cols-[1fr_auto_1fr] items-center gap-x-3 gap-y-2.5 pt-1"
    >
      <div
        class="col-start-2 row-start-1 flex w-24 flex-col items-center gap-1 text-ink-gray-5 sm:w-36"
      >
        <span class="h-5 text-base font-medium tabular-nums text-ink-gray-8">
          {{ isAnswered ? spoken(doc.duration) : '' }}
        </span>
        <div class="flex w-full items-center">
          <div class="flex-1 border-t border-outline-gray-3" />
          <Icon
            icon="lucide-chevron-right"
            class="-ml-2 size-4 text-ink-gray-4"
          />
        </div>
        <span class="h-5 text-p-sm leading-5">{{ statusLabel }}</span>
      </div>
      <template v-for="(party, i) in parties" :key="i">
        <div
          class="row-start-1 flex justify-center"
          :class="i ? 'col-start-3' : 'col-start-1'"
        >
          <Avatar
            v-if="party.isNamed"
            :image="party.image"
            :label="party.name"
            size="3xl"
          />
          <Avatar v-else size="3xl" label="#">
            <Icon icon="lucide-phone" class="size-5" />
          </Avatar>
        </div>
        <div
          class="row-start-2 flex min-w-0 flex-col items-center gap-1 text-center"
          :class="i ? 'col-start-3' : 'col-start-1'"
        >
          <span class="max-w-full truncate font-medium text-ink-gray-8">
            {{ party.name }}
          </span>
          <span class="h-4 whitespace-nowrap text-p-sm text-ink-gray-5">
            {{ party.isNamed ? party.phone : '' }}
          </span>
        </div>
      </template>
    </div>

    <!-- a list row's data draws the people first; the rest waits for the call -->
    <RecordBodySkeleton v-if="isPartial" :record="doc" part="rows" />
    <div v-else class="flex flex-col gap-2">
      <RecordingPlayer
        v-if="log.recording_url_path"
        :src="log.recording_url_path"
        :duration="doc.duration || 0"
      />
      <div
        class="divide-y divide-outline-gray-1 rounded-4 border border-outline-gray-2"
      >
        <button
          v-for="row in rows"
          :key="row.key"
          type="button"
          class="flex w-full gap-2.5 px-3 text-left first:rounded-t-4 last:rounded-b-4 hover:bg-surface-gray-1"
          :class="isPhone ? 'items-start py-2.5' : 'h-11 items-center'"
          @click="open(row)"
        >
          <Icon
            :icon="row.icon"
            class="size-4 shrink-0 text-ink-gray-6"
            :class="{ 'mt-0.5': isPhone }"
          />
          <!-- a phone row wraps: the title, then its text and status -->
          <div
            class="flex min-w-0 flex-1 gap-2.5"
            :class="isPhone ? 'flex-col gap-1' : 'items-center'"
          >
            <span
              class="truncate text-ink-gray-8"
              :class="!isPhone && row.text && 'max-w-[55%] shrink-0'"
            >
              {{ row.title }}
            </span>
            <div class="flex min-w-0 flex-1 items-center gap-2.5">
              <span class="min-w-0 flex-1 truncate text-ink-gray-5">
                {{ row.text }}
              </span>
              <span class="shrink-0 text-p-sm text-ink-gray-5">
                {{ row.meta }}
              </span>
            </div>
          </div>
        </button>
        <div v-if="!log.reference" class="flex h-11 items-center gap-2.5 px-3">
          <Icon
            icon="lucide-link-2-off"
            class="size-4 shrink-0 text-ink-gray-6"
          />
          <span class="flex-1 truncate text-ink-gray-5">
            {{ __('Not linked to a lead or deal') }}
          </span>
        </div>
      </div>
    </div>
  </div>
  <div v-else-if="failed" class="py-6 text-center text-base text-ink-gray-5">
    {{ __('The call could not be loaded.') }}
  </div>
  <RecordBodySkeleton v-else :record="doc" />
</template>

<script setup>
import Icon from '@/components/Icon.vue'
import { callEnabled } from '@/composables/telephony'
import { isPhone } from '@/composables/phone'
import { useDocument } from '@/data/document'
import { TASK_COLUMNS } from '@pages/doctypes/crm_task/list'
import { usersStore } from '@/stores/users'
import { formatPhone, getCallStatusLabel, spoken } from '@/utils/callLog'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { Avatar, dayjs, dayjsLocal } from 'frappe-ui'
import { computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getCallActions } from './callActions'
import { getCallCommands } from './callCommands'
import { getSummaryShape } from './callColumns'
import RecordBodySkeleton from './RecordBodySkeleton.vue'
import RecordingPlayer from './RecordingPlayer.vue'

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  doc: { type: Object, required: true },
  setHeader: { type: Function, default: () => {} },
  // record.js `body.data`, which the dialog or the full page loads and caches
  data: { type: Object, default: null },
  isPartial: { type: Boolean, default: false },
  failed: { type: Boolean, default: false },
  reload: { type: Function, default: () => {} },
})

const router = useRouter()
const { getUser } = usersStore()
const { permissions } = useDocument(props.doctype, props.name)

// get_call_log's answer (record.js `body.data`), else a list row's part of it
const log = computed(() => props.data)
const isLoaded = computed(() => Boolean(log.value) && !props.isPartial)

const isIncoming = computed(() => props.doc.type === 'Incoming')
const isAnswered = computed(
  () => props.doc.status === 'Completed' && props.doc.duration > 0,
)
const statusLabel = computed(() =>
  getCallStatusLabel(props.doc.status, props.doc.type),
)

// the user's side is a CRM user; the other is get_call_log's contact, or its number
const parties = computed(() => {
  const user = getUserParty(
    isIncoming.value ? props.doc.receiver : props.doc.caller,
  )
  const contact = log.value.contact
  const other = {
    isNamed: Boolean(contact),
    name: contact?.full_name,
    image: contact?.image,
  }
  const [caller, receiver] = isIncoming.value ? [other, user] : [user, other]
  return [
    withNumber(caller, props.doc.from),
    withNumber(receiver, props.doc.to),
  ]
})

function getUserParty(email) {
  const user = email && getUser(email)
  return { isNamed: Boolean(user), name: user?.full_name, image: user?.image }
}

function withNumber(party, number) {
  const phone = formatPhone(number)
  return { ...party, name: party.isNamed ? party.name : phone, phone }
}

const rows = computed(() => [
  ...getReferenceRows(log.value.reference),
  ...(log.value.notes || []).map((note) => ({
    key: `note-${note.name}`,
    doctype: 'FCRM Note',
    name: note.name,
    icon: 'lucide-notebook-pen',
    title: note.title || __('Untitled note'),
    text: note.content,
    meta: __('Note'),
  })),
  ...(log.value.tasks || []).map((task) => ({
    key: `task-${task.name}`,
    doctype: 'CRM Task',
    name: String(task.name),
    icon: TASK_COLUMNS.status.icon[task.status] || 'lucide-circle',
    title: task.title,
    text: task.due_date
      ? __('Due {0}', [dayjs(task.due_date).format('ddd, MMM D')])
      : '',
    meta: __(task.status),
  })),
])

function getReferenceRows(reference) {
  if (!reference) return []
  const isDeal = reference.doctype === 'CRM Deal'
  return [
    {
      key: reference.name,
      doctype: reference.doctype,
      name: reference.name,
      icon: isDeal ? 'lucide-handshake' : 'lucide-user-round',
      title: reference.title,
      text: isDeal ? __('Deal') : __('Lead'),
      meta: reference.status ? __(reference.status) : '',
    },
  ]
}

function open(row) {
  openRecord(row.doctype, row.name)
}

function openRecord(doctype, name) {
  router.push(getDoctypeRoute(doctype, name))
}

const commands = computed(() =>
  getCallCommands({
    log: { ...log.value, ...props.doc },
    open: openRecord,
    reload: props.reload,
  }),
)

// the record alone gives the buttons, so they draw with the skeleton; the
// call's lead or deal, once loaded, has the last word on Create Lead
const actions = computed(() =>
  getCallActions({
    call: {
      type: props.doc.type,
      status: props.doc.status,
      hasRecording: Boolean(
        isLoaded.value ? log.value.recording_url_path : props.doc.recording_url,
      ),
    },
    isLinked: isLoaded.value
      ? Boolean(log.value.reference)
      : getSummaryShape(props.doc).isLinked,
    canCall: callEnabled.value,
    canWrite: Boolean(permissions.data?.permissions?.write),
  }),
)

function toButton(item) {
  return { ...item, onClick: (event) => commands.value[item.name](event) }
}

// the call's start, on the user's clock: the start time, else its end less its length
const startedAt = computed(() => {
  const { start_time, end_time, creation, duration } = props.doc
  if (start_time) return dayjsLocal(start_time)
  return dayjsLocal(end_time || creation).subtract(duration || 0, 'second')
})

watch(
  [log, actions, startedAt],
  () =>
    props.setHeader({
      title: isIncoming.value ? __('Incoming Call') : __('Outgoing Call'),
      subtitle: startedAt.value.format('ddd, MMM D, YYYY · h:mm A'),
      primary: actions.value.primary ? toButton(actions.value.primary) : null,
      buttons: actions.value.buttons.map(toButton),
      // a note or task made from ⋯ links to the call's lead or deal, once loaded
      menu: isLoaded.value ? actions.value.menu.map(toButton) : [],
    }),
  { immediate: true },
)
</script>
