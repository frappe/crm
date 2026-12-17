<!-- The reading pane's Snooze menu: a time, until the customer replies, or a picked date and time. On a snoozed item the button says when it comes back. -->
<template>
  <Dropdown v-model:open="open" :options="options" align="end">
    <ShortcutTooltip
      :label="__('Snooze')"
      :combo="getShortcutCombo(SHORTCUTS.inboxSnooze)"
    >
      <Button
        v-if="label"
        variant="ghost"
        iconLeft="lucide-alarm-clock"
        :label="label"
      />
      <Button
        v-else
        variant="ghost"
        icon="lucide-alarm-clock"
        :label="__('Snooze')"
      />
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
import { getSnoozeChoices, timeFormat } from '@/utils/inbox'
import { SHORTCUTS, getShortcutCombo } from '@/utils/shortcuts'
import { DateTimePicker, Dialog, Dropdown, dayjs, dayjsLocal } from 'frappe-ui'
import { computed, ref, watch } from 'vue'

defineProps({
  /** A snoozed item's button label, when it comes back: "Until 09:00". */
  label: { type: String, default: '' },
})

/** `snooze`: `{ until, untilReply }`, `until` in the system's time zone. */
const emit = defineEmits(['snooze'])

// the date parts of each choice's time, before the system's time format
const DAY_FORMAT = { later: '', tomorrow: 'ddd ', nextWeek: 'ddd D MMM, ' }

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
    options: getSnoozeChoices(openedAt.value).map(({ key, label, until }) => ({
      label,
      icon: 'lucide-clock',
      // already the user's time: dayjsLocal would shift it again
      time: dayjs(until).format(DAY_FORMAT[key] + timeFormat()),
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
