<template>
  <div class="flex flex-col gap-2 border-b px-4 pb-4 pt-3 sm:px-6 sm:pb-3.5">
    <div
      class="flex min-h-9 items-center justify-between gap-3 max-sm:min-h-11"
    >
      <Tooltip :text="sourceText" :disabled="isPhone">
        <div class="flex -ml-2">
          <DropdownSheet :options="statusOptions" :title="__('Status')">
            <template #default="{ open }">
              <Button
                variant="ghost"
                class="data-[state=open]:bg-surface-gray-3"
                :label="data.communication_status"
                :iconRight="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
              >
                <template v-if="source" #prefix>
                  <SourceMark :source="source" />
                </template>
              </Button>
            </template>
            <template v-if="source" #header>
              <SourceLine
                :source="source"
                :text="sourceText"
                class="px-3 pb-2"
              />
            </template>
          </DropdownSheet>
        </div>
      </Tooltip>
      <Tooltip v-if="clock" :text="dueText">
        <span
          class="cursor-default whitespace-nowrap text-base font-medium"
          :class="tone.text"
        >
          {{ timeText }}
        </span>
      </Tooltip>
    </div>
    <template v-if="clock">
      <div
        class="h-1.5 overflow-hidden rounded-full bg-surface-gray-2"
        role="progressbar"
        :aria-label="timeText"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="Math.round(clock.fraction * 100)"
      >
        <div
          class="h-full rounded-full"
          :class="tone.bar"
          :style="{ width: `${clock.fraction * 100}%` }"
        />
      </div>
      <div class="flex justify-between gap-3 text-base text-ink-gray-5">
        <span class="whitespace-nowrap">
          {{ __('Since {0}', [formatClockTime(clock.startAt)]) }}
        </span>
        <Tooltip :text="repliedText">
          <span class="truncate">{{ endText }}</span>
        </Tooltip>
      </div>
    </template>
  </div>
</template>
<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import { isPhone } from '@/composables/phone'
import { Tooltip, dayjsLocal } from 'frappe-ui'
import { formatDate } from '@/utils'
import { getSlaClock, formatShortDuration } from '@/utils/slaClock'
import { describeStatusSource } from '@/utils/statusSource'
import { statusesStore } from '@/stores/statuses'
import { usersStore } from '@/stores/users'
import { useTelemetry } from '@framework/ui/telemetry'
import { useNow } from '@vueuse/core'
import { computed, h } from 'vue'

const data = defineModel({ type: Object, default: () => ({}) })
const emit = defineEmits(['updateField'])

const { communicationStatuses } = statusesStore()
const { getUser } = usersStore()
const { capture } = useTelemetry()

/** A person's avatar when they set the status by hand, else the channel's icon. */
const SourceMark = (props) =>
  props.source.user
    ? h(UserAvatar, { user: props.source.user, size: 'xs', hideStatus: true })
    : h('span', {
        class: [props.source.icon, 'size-4 shrink-0 text-ink-gray-5'],
        'aria-hidden': 'true',
      })
SourceMark.props = ['source']

const SourceLine = (props) =>
  h('div', { class: 'flex items-center gap-2 text-p-base text-ink-gray-6' }, [
    h(SourceMark, { source: props.source }),
    h('span', { class: 'truncate' }, props.text),
  ])
SourceLine.props = ['source', 'text']

const now = useNow({ interval: 30 * 1000 })
const clock = computed(() =>
  getSlaClock(data.value, now.value, (value) => dayjsLocal(value).toDate()),
)

const TONES = {
  waiting: { text: 'text-ink-amber-8', bar: 'bg-surface-amber-6' },
  overdue: { text: 'text-ink-red-7', bar: 'bg-surface-red-6' },
  late: { text: 'text-ink-red-7', bar: 'bg-surface-red-6' },
  met: { text: 'text-ink-green-7', bar: 'bg-surface-green-6' },
}
const tone = computed(() => TONES[clock.value?.state] || TONES.waiting)

const timeText = computed(() => {
  const { state, minutes } = clock.value
  const duration = formatShortDuration(minutes)
  if (state === 'waiting') return __('{0} left', [duration])
  if (state === 'met') return __('Met in {0}', [duration])
  return __('{0} late', [duration])
})

const dueText = computed(() => {
  const label = clock.value.isRolling
    ? __('Reply due {0}')
    : __('First response due {0}')
  return label.replace('{0}', formatDate(clock.value.dueAt, 'MMM D, h:mm A'))
})

const endText = computed(() => {
  const { state, dueAt, endAt } = clock.value
  if (state === 'waiting') return __('Due {0}', [formatClockTime(dueAt)])
  if (state === 'overdue') return __('Was due {0}', [formatClockTime(dueAt)])
  return source.value?.label || __('Replied {0}', [formatClockTime(endAt)])
})

/** Who replied and when, on the caption that names them. */
const repliedText = computed(() =>
  ['met', 'late'].includes(clock.value.state) ? sourceText.value : '',
)

/** "9:12 AM" today, "tomorrow, 10:00 AM", else "Dec 5, 9:12 AM", in the user's time zone. */
function formatClockTime(date) {
  const day = dayjsLocal(date)
  const today = dayjsLocal(now.value)
  const time = day.format('h:mm A')
  if (day.isSame(today, 'day')) return time
  if (day.isSame(today.add(1, 'day'), 'day')) return __('tomorrow, {0}', [time])
  return day.format('MMM D, h:mm A')
}

const source = computed(() => {
  const { communication_status_source, communication_status_set_by } =
    data.value
  const described = describeStatusSource(
    communication_status_source,
    communication_status_set_by
      ? getUser(communication_status_set_by).full_name
      : '',
  )
  if (!described) return null
  const byHand = communication_status_source === 'Manual'
  return { ...described, user: byHand ? communication_status_set_by : null }
})

const sourceText = computed(() => {
  if (!source.value) return ''
  const at = formatDate(data.value.communication_status_set_on, 'MMM D, h:mm A')
  return `${source.value.label} · ${at}`
})

const statusOptions = computed(() => {
  const statuses = (communicationStatuses.data || []).map((status) => ({
    label: status.name,
    selected: status.name === data.value.communication_status,
    slots: {
      suffix: ({ selected }) =>
        selected &&
        h('span', {
          class: 'lucide-check size-4 shrink-0 text-ink-gray-7',
          'aria-hidden': 'true',
        }),
    },
    onClick: () => {
      capture('sla_status_change')
      emit('updateField', 'communication_status', status.name)
    },
  }))
  if (!source.value || isPhone.value) return statuses
  const sourceItem = {
    label: sourceText.value,
    disabled: true,
    slots: {
      item: () =>
        h(SourceLine, {
          source: source.value,
          text: sourceText.value,
          class: 'px-2 py-1.5',
        }),
    },
  }
  return [
    { group: 'source', hideLabel: true, options: [sourceItem] },
    { group: 'status', hideLabel: true, options: statuses },
  ]
})
</script>
