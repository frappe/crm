<!-- The reading pane's Snooze menu: a time, until the customer replies, or a picked date and time. -->
<template>
  <Dropdown v-model:open="open" :options="options" align="end">
    <ShortcutTooltip
      :label="__('Snooze')"
      :combo="getShortcutCombo(SHORTCUTS.inboxSnooze)"
    >
      <Button variant="ghost" icon="lucide-alarm-clock" />
    </ShortcutTooltip>
    <template #item-suffix="{ item }">
      <span v-if="item.time" class="text-sm tabular-nums text-ink-gray-5">
        {{ item.time }}
      </span>
    </template>
  </Dropdown>
  <Dialog
    v-model="showPicker"
    :options="{
      title: __('Snooze until'),
      size: 'sm',
      actions: [
        {
          label: __('Snooze'),
          variant: 'solid',
          disabled: !isFuture,
          onClick: snoozeUntilPicked,
        },
      ],
    }"
  >
    <template #body-content>
      <DateTimePicker
        v-model="picked"
        :placeholder="__('Pick a date and time')"
      />
    </template>
  </Dialog>
</template>

<script setup>
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import { toSystemTime } from '@/composables/event'
import { getSnoozeTimes } from '@/utils/inbox'
import { SHORTCUTS, getShortcutCombo } from '@/utils/shortcuts'
import { DateTimePicker, Dialog, Dropdown, dayjs, dayjsLocal } from 'frappe-ui'
import { computed, ref, watch } from 'vue'

/** `snooze`: `{ until, untilReply }`, `until` in the system's time zone. */
const emit = defineEmits(['snooze'])

const LABELS = {
  later: __('Later today'),
  tomorrow: __('Tomorrow'),
  nextWeek: __('Next week'),
}
const TIME_FORMAT = {
  later: 'HH:mm',
  tomorrow: 'ddd HH:mm',
  nextWeek: 'ddd D MMM, HH:mm',
}

const showPicker = ref(false)
// DateTimePicker gives the picked time in the system's time zone
const picked = ref('')
const isFuture = computed(
  () =>
    Boolean(picked.value) &&
    toSystemTime(dayjsLocal().format('YYYY-MM-DD HH:mm:ss')) < picked.value,
)

// the times count from when the menu opens, so "Later today" is three hours from then
const open = ref(false)
const openedAt = ref(dayjsLocal())
watch(open, (isOpen) => isOpen && (openedAt.value = dayjsLocal()))

const options = computed(() => [
  {
    group: '',
    hideLabel: true,
    options: getSnoozeTimes(openedAt.value).map(({ key, until }) => ({
      label: LABELS[key],
      icon: 'lucide-clock',
      // already the user's time: dayjsLocal would shift it again
      time: dayjs(until).format(TIME_FORMAT[key]),
      onClick: () => emit('snooze', { until: toSystemTime(until) }),
    })),
  },
  {
    group: '',
    hideLabel: true,
    options: [
      {
        label: __('Until they reply'),
        icon: 'lucide-reply',
        onClick: () => emit('snooze', { untilReply: true }),
      },
      {
        label: __('Pick date and time'),
        icon: 'lucide-calendar',
        onClick: () => (showPicker.value = true),
      },
    ],
  },
])

function snoozeUntilPicked() {
  showPicker.value = false
  emit('snooze', { until: picked.value })
}

/** Opens the menu (the H key). */
defineExpose({ open: () => (open.value = true) })
</script>
