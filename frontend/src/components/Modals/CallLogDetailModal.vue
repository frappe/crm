<!-- eslint-disable vue/no-v-html -->
<template>
  <Dialog v-model:open="show" bare>
    <template #default>
      <div class="bg-surface-elevation-2 px-4 pb-6 pt-5 sm:px-6">
        <div class="mb-5 flex items-center justify-between">
          <div>
            <Dialog.Title as-child>
              <h3 class="text-3xl-semibold leading-6 text-ink-gray-9">
                {{ __('Call Details') }}
              </h3>
            </Dialog.Title>
          </div>
          <div class="flex items-center gap-1">
            <Dropdown
              :options="[
                {
                  group: __('Options'),
                  hideLabel: true,
                  options: [
                    {
                      label: note ? __('Edit Note') : __('Add Note'),
                      icon: NoteIcon,
                      onClick: () => showNote(note),
                    },
                    ...(task
                      ? [
                          {
                            label: __('Edit Task'),
                            icon: TaskIcon,
                            onClick: () => showTask(task),
                          },
                        ]
                      : []),
                    {
                      label: __('Open full page'),
                      icon: 'lucide-maximize-2',
                      onClick: (event) =>
                        openFullPage(
                          router,
                          'CRM Call Log',
                          callLog?.data?.name,
                          event,
                        ),
                    },
                  ],
                },
              ]"
            >
              <template #default>
                <Button
                  variant="ghost"
                  icon="lucide-more-horizontal"
                  :disabled="!callLog?.data"
                />
              </template>
            </Dropdown>
            <FollowUpPopover
              v-if="callLog?.data && !task"
              :doctype="referenceDefaults().reference_doctype"
              :docname="referenceDefaults().reference_docname"
              :title="followUpTitle"
              @created="linkTaskToCallLog"
            >
              <Button
                variant="ghost"
                :tooltip="__('Follow up')"
                icon="lucide-calendar-clock"
                class="w-7"
              />
            </FollowUpPopover>
            <Button
              v-if="!isMobileView"
              variant="ghost"
              :tooltip="__('Edit Call Log')"
              :icon="EditIcon"
              class="w-7"
              @click="openCallLogModal"
            />
            <Dialog.Close as-child>
              <Button
                :aria-label="__('Close')"
                icon="lucide-x"
                variant="ghost"
                class="w-7"
              />
            </Dialog.Close>
          </div>
        </div>
        <div class="flex flex-col gap-3.5">
          <div
            v-for="field in detailFields"
            :key="field.name"
            class="flex gap-2 text-base text-ink-gray-8"
          >
            <div class="grid size-7 place-content-center">
              <component :is="field.icon" />
            </div>
            <div class="flex min-h-7 w-full items-center gap-2">
              <div
                v-if="field.name == 'receiver'"
                class="flex items-center gap-1"
              >
                <Avatar
                  :image="field.value.caller.image"
                  :label="field.value.caller.label"
                  size="sm"
                />
                <div class="ml-1 flex flex-col gap-1">
                  {{ field.value.caller.label }}
                </div>
                <span
                  class="lucide-arrow-right mx-1 h-4 w-4 text-ink-gray-5"
                  aria-hidden="true"
                />
                <Avatar
                  :image="field.value.receiver.image"
                  :label="field.value.receiver.label"
                  size="sm"
                />
                <div class="ml-1 flex flex-col gap-1">
                  {{ field.value.receiver.label }}
                </div>
              </div>
              <Tooltip v-else-if="field.tooltip" :text="field.tooltip">
                {{ field.value }}
              </Tooltip>
              <div
                v-else-if="field.name == 'recording_url_path'"
                class="w-full"
              >
                <audio
                  v-if="!recordingError"
                  class="audio-control w-full"
                  controls
                  :src="field.value"
                  @error="recordingError = true"
                ></audio>
                <div
                  v-else
                  class="flex h-9 items-center text-base text-ink-gray-5"
                >
                  {{ __('Recording not available') }}
                </div>
              </div>
              <div
                v-else-if="field.name == 'note'"
                class="w-full cursor-pointer rounded-4 border px-2 pt-1.5 text-base text-ink-gray-7"
                @click="() => showNote(field.value?.name)"
              >
                <FadedScrollableDiv class="max-h-24 min-h-16 overflow-y-auto">
                  <div
                    v-if="field.value?.title"
                    :class="[field.value?.content ? 'mb-1 font-bold' : '']"
                    v-html="sanitizeHTML(field.value?.title)"
                  />
                  <div
                    v-if="field.value?.content"
                    v-html="sanitizeHTML(field.value?.content)"
                  />
                </FadedScrollableDiv>
              </div>
              <div
                v-else-if="field.name == 'task'"
                class="w-full cursor-pointer rounded-4 border px-2 pt-1.5 text-base text-ink-gray-7"
                @click="() => showTask(field.value?.name)"
              >
                <FadedScrollableDiv class="max-h-24 min-h-16 overflow-y-auto">
                  <div
                    v-if="field.value?.title"
                    :class="[field.value?.description ? 'mb-1 font-bold' : '']"
                    v-html="sanitizeHTML(field.value?.title)"
                  />
                  <div
                    v-if="field.value?.description"
                    v-html="sanitizeHTML(field.value?.description)"
                  />
                </FadedScrollableDiv>
              </div>
              <div v-else :class="field.color ? `text-${field.color}-600` : ''">
                {{ field.value }}
              </div>
              <div v-if="field.link">
                <ArrowUpRightIcon
                  class="h-4 w-4 shrink-0 cursor-pointer text-ink-gray-5 hover:text-ink-gray-8"
                  @click="() => field.link()"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
      <div
        v-if="!callLog?.data?._lead && !callLog?.data?._deal"
        class="px-4 pb-7 pt-4 sm:px-6"
      >
        <Button
          class="w-full"
          variant="solid"
          :label="__('Create Lead')"
          @click="createLead"
        />
      </div>
    </template>
  </Dialog>
</template>

<script setup>
import EditIcon from '@/components/Icons/EditIcon.vue'
import ArrowUpRightIcon from '@/components/Icons/ArrowUpRightIcon.vue'
import DurationIcon from '@/components/Icons/DurationIcon.vue'
import ContactsIcon from '@/components/Icons/ContactsIcon.vue'
import LeadsIcon from '@/components/Icons/LeadsIcon.vue'
import Dealsicon from '@/components/Icons/DealsIcon.vue'
import CalendarIcon from '@/components/Icons/CalendarIcon.vue'
import NoteIcon from '@/components/Icons/NoteIcon.vue'
import TaskIcon from '@/components/Icons/TaskIcon.vue'
import CheckCircleIcon from '@/components/Icons/CheckCircleIcon.vue'
import FadedScrollableDiv from '@/components/FadedScrollableDiv.vue'
import FollowUpPopover from '@/components/FollowUp/FollowUpPopover.vue'
import Icon from '@/components/Icon.vue'
import { getCallLogDetail } from '@/utils/callLog'
import { openFullPage } from '@/utils/recordDialog'
import { sanitizeHTML } from '@/utils'
import { isMobileView } from '@/composables/settings'
import { useDoctypeModal } from '@/composables/doctypeModal'
import { useDocument } from '@/data/document'
import { useTelemetry } from '@framework/ui/telemetry'
import { useCrmOnboarding } from '@/composables/onboarding'
import { Dialog, Dropdown, Avatar, Tooltip, call, toast } from 'frappe-ui'
import { ref, computed, h, watch } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()

const show = defineModel({ type: Boolean })

const callLog = defineModel('callLog', { type: Object })

const emit = defineEmits(['afterUpdate'])

const { completeStep } = useCrmOnboarding()
const { capture } = useTelemetry()
const { showModal } = useDoctypeModal()

const note = ref('')
const task = ref('')
// a call log can carry a recording_url that no longer resolves to a playable file
// (recording never made / expired) — track load failure to show a fallback instead
// of a dead 0:00 player
const recordingError = ref(false)

function referenceDefaults() {
  const data = callLog.value?.data
  if (data?._lead)
    return { reference_doctype: 'CRM Lead', reference_docname: data._lead }
  if (data?._deal)
    return { reference_doctype: 'CRM Deal', reference_docname: data._deal }
  return {}
}

function showNote(name) {
  showModal({
    name,
    doctype: 'FCRM Note',
    title: 'Note',
    defaults: name ? {} : referenceDefaults(),
    callbacks: {
      afterInsert: (d) => addNoteToCallLog(d, true),
      afterUpdate: (d) => addNoteToCallLog(d, false),
    },
  })
}

function showTask(name) {
  showModal({
    name,
    doctype: 'CRM Task',
    title: 'Task',
    defaults: name
      ? {}
      : { status: 'Backlog', priority: 'Low', ...referenceDefaults() },
    callbacks: {
      afterInsert: (d) => addTaskToCallLog(d, true),
      afterUpdate: (d) => addTaskToCallLog(d, false),
    },
  })
}

async function addNoteToCallLog(_note, isInsert = false) {
  if (isInsert && _note.name) {
    await call('crm.integrations.api.add_note_to_call_log', {
      call_sid: callLog.value?.data?.id,
      note: _note,
    })
    capture('note_created')
  } else {
    capture('note_updated')
  }
  callLog.value?.reload?.()
}

async function addTaskToCallLog(_task, isInsert = false) {
  if (isInsert && _task.name) {
    await linkTaskToCallLog(_task)
    completeStep('create_first_task')
    capture('task_created')
  } else {
    capture('task_updated')
    callLog.value?.reload?.()
  }
}

async function linkTaskToCallLog(_task) {
  await call('crm.integrations.api.add_task_to_call_log', {
    call_sid: callLog.value?.data?.id,
    task: _task,
  })
  callLog.value?.reload?.()
}

const followUpTitle = computed(() => {
  const data = callLog.value?.data
  const contact = data?.type === 'Incoming' ? data?._caller : data?._receiver
  return __('Follow up with {0}', [contact?.label || __('contact')])
})

const detailFields = computed(() => {
  if (!callLog.value?.data) return []

  let data = JSON.parse(JSON.stringify(callLog.value?.data))

  for (const key in data) {
    data[key] = getCallLogDetail(key, data)
  }
  let details = [
    {
      icon: h(Icon, {
        icon: data.type.icon,
        class: 'h-3.5 w-3.5',
      }),
      name: 'type',
      value: data.type.label + ' Call',
    },
    {
      icon: ContactsIcon,
      name: 'receiver',
      value: {
        receiver: data.receiver,
        caller: data.caller,
      },
    },
    {
      icon: data._lead ? LeadsIcon : Dealsicon,
      name: 'reference_doc',
      value: data._lead ? 'Lead' : 'Deal',
      link: () => {
        if (data._lead) {
          router.push({
            name: 'Lead',
            params: { leadId: data._lead },
          })
        } else {
          router.push({
            name: 'Deal',
            params: { dealId: data._deal },
          })
        }
      },
      condition: () => data._lead || data._deal,
    },
    {
      icon: CalendarIcon,
      name: 'creation',
      value: data.creation.label,
      tooltip: data.creation.label,
    },
    {
      icon: DurationIcon,
      name: 'duration',
      value: data.duration.label,
    },
    {
      icon: CheckCircleIcon,
      name: 'status',
      value: data.status.label,
      color: data.status.color,
    },
    {
      icon: h('span', {
        class: 'lucide-play-circle h-4 w-4 mt-2',
        'aria-hidden': true,
      }),
      name: 'recording_url_path',
      value: data.recording_url_path,
    },
    {
      icon: NoteIcon,
      name: 'note',
      value: data._notes?.[0] ?? null,
    },
    {
      icon: TaskIcon,
      name: 'task',
      value: data._tasks?.[0] ?? null,
    },
  ]

  return details
    .filter((detail) => detail.value)
    .filter((detail) => (detail.condition ? detail.condition() : true))
})

const d = ref({})
const leadDetails = ref({})

async function createLead() {
  await d.value.triggerOnCreateLead?.(
    callLog.value?.data,
    leadDetails.value,
    () => (show.value = false),
  )

  call('crm.fcrm.doctype.crm_call_log.crm_call_log.create_lead_from_call_log', {
    call_log: callLog.value?.data,
    lead_details: leadDetails.value,
  })
    .then((d) => {
      if (d) {
        router.push({ name: 'Lead', params: { leadId: d } })
      }
    })
    .catch((err) => {
      toast.error(
        __('Error creating lead: {0}', [err.messages?.[0] || err.message]),
      )
    })
}

function openCallLogModal() {
  showModal({
    name: callLog.value?.data?.name,
    doctype: 'CRM Call Log',
    title: 'Call Log',
    callbacks: {
      afterUpdate: () => {
        callLog.value.reload()
        emit('afterUpdate')
        capture('call_log_updated')
      },
    },
  })
}

watch(
  () => callLog.value?.data,
  (data) => {
    if (!data) return
    const parsed = JSON.parse(JSON.stringify(data))
    note.value = parsed._notes?.[0]?.name ?? null
    task.value = parsed._tasks?.[0]?.name ?? null
  },
  { immediate: true, deep: true },
)

watch(
  () => callLog.value?.data?.name,
  (value) => {
    if (!value) return
    recordingError.value = false
    d.value = useDocument('CRM Call Log', value)
  },
)

// also reset when the modal reopens — the name watch above won't fire when the
// same call log is opened again, which would otherwise keep a stale error state
// and hide a now-playable recording behind "Recording not available"
watch(show, (value) => {
  if (value) recordingError.value = false
})

// and reset when the recording source changes — a reload (e.g. afterUpdate)
// can make a previously-missing recording available while the modal stays open,
// leaving name and show unchanged so neither watch above fires
watch(
  () => callLog.value?.data?.recording_url_path,
  () => {
    recordingError.value = false
  },
)
</script>

<style scoped>
.audio-control {
  height: 36px;
  outline: none;
  border-radius: 10px;
  cursor: pointer;
  background-color: rgb(237, 237, 237);
}

audio::-webkit-media-controls-panel {
  background-color: rgb(237, 237, 237) !important;
}

.audio-control::-webkit-media-controls-panel {
  background-color: white;
}
</style>
