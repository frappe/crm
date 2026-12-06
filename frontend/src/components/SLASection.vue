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
    <div :class="[rowClass, 'max-sm:min-h-[60px]']">
      <div :class="labelClass">{{ __('Status') }}</div>
      <DropdownSheet :options="statusOptions" :title="__('Status')">
        <template #default="{ open }">
          <Button
            class="form-control bg-surface-base hover:bg-surface-base max-sm:-mr-2"
            :label="data.communication_status"
            :iconRight="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
          />
        </template>
        <template #footer>
          <p class="px-3 pt-3 text-p-base text-ink-gray-5">
            {{ automaticHint }}
          </p>
        </template>
      </DropdownSheet>
    </div>
    <div v-if="source" :class="rowClass">
      <div :class="labelClass">{{ __('Set by') }}</div>
      <Tooltip
        :text="`${source.label} · ${formatDate(data.communication_status_set_on)}`"
      >
        <div class="flex min-w-0 items-center gap-2 text-ink-gray-8">
          <span
            :class="source.icon"
            class="size-4 shrink-0 text-ink-gray-5"
            aria-hidden="true"
          />
          <span class="truncate">{{ source.label }}</span>
          <span v-if="isPhone" class="shrink-0 text-ink-gray-5">
            · {{ prettyDate(data.communication_status_set_on, true) }}
          </span>
        </div>
      </Tooltip>
    </div>
  </div>
</template>
<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import { isPhone } from '@/composables/phone'
import { Tooltip } from 'frappe-ui'
import { timeAgo, formatDate, formatTime, prettyDate } from '@/utils'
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
const automaticHint = __('Email, WhatsApp and calls set this.')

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

const statusOptions = computed(() => [
  {
    group: __('Set by hand'),
    options: (communicationStatuses.data || []).map((status) => ({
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
    })),
  },
  {
    group: 'hint',
    hideLabel: true,
    options: [
      {
        label: automaticHint,
        disabled: true,
        condition: () => !isPhone.value,
        slots: {
          item: () =>
            h(
              'div',
              { class: 'px-2 py-1.5 text-p-base text-ink-gray-5' },
              automaticHint,
            ),
        },
      },
    ],
  },
])

const source = computed(() => {
  const user = data.value.communication_status_set_by
  return describeStatusSource(
    data.value.communication_status_source,
    user ? getUser(user).full_name : '',
  )
})
</script>

<style scoped>
:deep(.form-control button) {
  border-color: transparent;
  background: transparent;
}
</style>
