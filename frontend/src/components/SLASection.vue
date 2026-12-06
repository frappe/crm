<template>
  <div class="flex flex-col border-b px-4 py-1 sm:gap-1 sm:px-6 sm:py-3">
    <div :class="rowClass">
      <div :class="labelClass">{{ __(responseType) }}</div>
      <Tooltip :text="badge.tooltip">
        <Badge
          class="cursor-pointer"
          :label="badge.label"
          variant="subtle"
          :theme="badge.color"
        />
      </Tooltip>
    </div>
    <div :class="rowClass">
      <div :class="labelClass">{{ __('Status') }}</div>
      <Tooltip :text="sourceText" :disabled="isPhone">
        <div class="flex">
          <DropdownSheet :options="statusOptions" :title="__('Status')">
            <template #default="{ open }">
              <Button
                class="form-control bg-surface-base hover:bg-surface-base max-sm:-mr-2"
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
    </div>
  </div>
</template>
<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import { isPhone } from '@/composables/phone'
import { Tooltip } from 'frappe-ui'
import { timeAgo, formatDate, formatTime } from '@/utils'
import { describeStatusSource } from '@/utils/statusSource'
import { statusesStore } from '@/stores/statuses'
import { usersStore } from '@/stores/users'
import { useTelemetry } from '@framework/ui/telemetry'
import { computed, h } from 'vue'

const data = defineModel({ type: Object, default: () => ({}) })
const emit = defineEmits(['updateField'])

const { communicationStatuses } = statusesStore()
const { getUser } = usersStore()
const { capture } = useTelemetry()

const rowClass =
  'flex items-center gap-2 text-base max-sm:min-h-[52px] max-sm:justify-between sm:min-h-9'
const labelClass = 'shrink-0 text-ink-gray-5 sm:w-[106px] sm:text-sm'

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

const responseType = computed(() => {
  const { first_responded_on, last_responded_on, sla_status } = data.value
  const isRolling =
    Boolean(first_responded_on) &&
    Boolean(last_responded_on) &&
    (sla_status != 'Fulfilled' || first_responded_on != last_responded_on)
  return isRolling ? 'Rolling Response' : 'First Response'
})

const badge = computed(() => {
  const doc = data.value
  let label = doc.sla_status
  let tooltip = doc.sla_status
  let color =
    doc.sla_status == 'Failed'
      ? 'red'
      : doc.sla_status == 'Fulfilled'
        ? 'green'
        : 'amber'

  if (['First Response Due', 'Rolling Response Due'].includes(doc.sla_status)) {
    label = timeAgo(doc.response_by)
    if (label == 'just now') label = 'In less than a minute'
    tooltip = formatDate(doc.response_by)
    if (new Date(doc.response_by) < new Date()) {
      color = 'red'
      if (label == __('In less than a minute')) label = 'less than a minute ago'
    }
  } else if (['Fulfilled', 'Failed'].includes(doc.sla_status)) {
    const responseTime = doc.last_response_time || doc.first_response_time
    label = __(doc.sla_status) + ' in ' + formatTime(responseTime)
    tooltip = formatDate(doc.last_responded_on || doc.first_responded_on)
  }
  return { label: __(label), tooltip: __(tooltip), color }
})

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

<style scoped>
:deep(.form-control button) {
  border-color: transparent;
  background: transparent;
}
</style>
