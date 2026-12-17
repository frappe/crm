<!-- The reading pane's Snooze menu: a time, until the customer replies, or a picked date and time. On a snoozed item the button says when it comes back. On a phone the menu and the date picker are bottom sheets. -->
<template>
  <DropdownSheet
    v-model:open="open"
    :options="options"
    :title="__('Snooze until')"
    align="end"
  >
    <ShortcutTooltip
      :label="__('Snooze')"
      :combo="getShortcutCombo(SHORTCUTS.inboxSnooze)"
    >
      <!-- a phone's action bar names the button -->
      <Button
        v-if="label || isPhone"
        variant="ghost"
        iconLeft="lucide-alarm-clock"
        :label="label || __('Snooze')"
      />
      <Button
        v-else
        variant="ghost"
        icon="lucide-alarm-clock"
        :label="__('Snooze')"
      />
    </ShortcutTooltip>
    <template #item-suffix="{ item }">
      <span v-if="item.suffix" class="text-sm tabular-nums text-ink-gray-5">
        {{ item.suffix }}
      </span>
    </template>
  </DropdownSheet>
  <DatePickerSheet
    v-if="isPhone"
    v-model:open="showPicker"
    :title="__('Snooze until')"
    :modelValue="typed"
    withTime
    required
    @update:modelValue="snoozeUntilTyped"
  />
  <Dialog
    v-else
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
import DatePickerSheet from '@/components/Controls/DatePickerSheet.vue'
import DropdownSheet from '@/components/DropdownSheet.vue'
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import { toSystemTime } from '@/composables/event'
import { isPhone } from '@/composables/phone'
import { getSnoozeChoices, timeFormat } from '@/utils/inbox'
import { SHORTCUTS, getShortcutCombo } from '@/utils/shortcuts'
import {
  Button,
  DateTimePicker,
  Dialog,
  dayjs,
  dayjsLocal,
  toast,
} from 'frappe-ui'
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
const typed = ref('')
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
      suffix: dayjs(until).format(DAY_FORMAT[key] + timeFormat()),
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
        onClick: () => {
          // the phone's sheet starts at the next whole hour
          typed.value = dayjsLocal()
            .add(1, 'hour')
            .startOf('hour')
            .format('YYYY-MM-DD HH:mm:ss')
          showPicker.value = true
        },
      },
    ],
  },
])

function snoozeUntilPicked() {
  showPicker.value = false
  emit('snooze', { until: picked.value })
}

// the phone's sheet gives the typed time, in the user's time zone
function snoozeUntilTyped(value) {
  if (value <= dayjsLocal().format('YYYY-MM-DD HH:mm:ss')) {
    // the sheet opens again on the time picked, to change it
    typed.value = value
    showPicker.value = true
    return toast.error(__('Pick a time in the future'))
  }
  emit('snooze', { until: toSystemTime(value) })
}

/** Opens the menu (the H key). */
defineExpose({ open: () => (open.value = true) })
</script>
