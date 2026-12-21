<!-- The reading pane's Snooze menu: a time, until the customer replies, or a picked date and time. On a snoozed item the button says when it comes back, and the menu can move it back to the Inbox. On a phone the menu and the date picker are bottom sheets. -->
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
  <InboxSnoozePicker
    v-model:open="showPicker"
    @snooze="(choice) => emit('snooze', choice)"
  />
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import InboxSnoozePicker from '@/components/Inbox/InboxSnoozePicker.vue'
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import { toSystemTime } from '@/composables/event'
import { isPhone } from '@/composables/phone'
import { getSnoozeChoices, timeFormat } from '@/utils/inbox'
import { SHORTCUTS, getShortcutCombo } from '@/utils/shortcuts'
import { Button, dayjs, dayjsLocal } from 'frappe-ui'
import { computed, ref, watch } from 'vue'

const props = defineProps({
  /** A snoozed item's button label, when it comes back: "Until 09:00". */
  label: { type: String, default: '' },
  /** The item is snoozed: the menu can move it back to the Inbox. */
  snoozed: { type: Boolean, default: false },
})

/**
 * `snooze`: `{ until, untilReply }`, `until` in the system's time zone.
 * `unsnooze`: move the snoozed item back to the Inbox now.
 */
const emit = defineEmits(['snooze', 'unsnooze'])

// the date parts of each choice's time, before the system's time format
const DAY_FORMAT = { later: '', tomorrow: 'ddd ', nextWeek: 'ddd D MMM, ' }

const showPicker = ref(false)

// the times count from when the menu opens, so "Later today" is three hours from then
const open = ref(false)
const openedAt = ref(dayjsLocal())
watch(open, (isOpen) => isOpen && (openedAt.value = dayjsLocal()))

const options = computed(() =>
  [
    props.snoozed && {
      group: '',
      hideLabel: true,
      options: [
        {
          label: __('Move back to Inbox'),
          icon: 'lucide-inbox',
          onClick: () => emit('unsnooze'),
        },
      ],
    },
    {
      group: '',
      hideLabel: true,
      options: getSnoozeChoices(openedAt.value).map(
        ({ key, label, until }) => ({
          label,
          icon: 'lucide-clock',
          // already the user's time: dayjsLocal would shift it again
          suffix: dayjs(until).format(DAY_FORMAT[key] + timeFormat()),
          onClick: () => emit('snooze', { until: toSystemTime(until) }),
        }),
      ),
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
  ].filter(Boolean),
)

/** Opens the menu (the H key). */
defineExpose({ open: () => (open.value = true) })
</script>
