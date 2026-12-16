<!-- One Inbox item on one line: channel, record, latest message, time. Unread shows by weight only. -->
<template>
  <router-link
    :to="itemRoute(row)"
    class="flex h-10 shrink-0 items-center gap-2 rounded-lg px-2 text-base transition hover:bg-surface-gray-2 focus-visible:bg-surface-gray-2 focus-visible:outline-none"
    @click="emit('open')"
  >
    <Icon
      :icon="channelIcon(row.last_channel)"
      class="size-4 shrink-0 text-ink-gray-6"
      :aria-label="row.last_channel"
    />
    <span
      class="w-32 shrink-0 truncate text-ink-gray-9 sm:w-48"
      :class="unread ? 'font-semibold' : 'font-normal'"
    >
      {{ row.title || row.reference_name }}
    </span>
    <span class="min-w-0 flex-1 truncate text-ink-gray-5">
      {{ preview }}
    </span>
    <span
      class="w-16 shrink-0 whitespace-nowrap text-right text-sm tabular-nums sm:w-20"
      :class="unread ? 'text-ink-gray-9' : 'text-ink-gray-5'"
    >
      {{ time }}
    </span>
  </router-link>
</template>

<script setup>
import Icon from '@/components/Icon.vue'
import { channelIcon, inboxTime, itemRoute } from '@/utils/inbox'
import { computed } from 'vue'

const props = defineProps({
  /** A `get_items` row. */
  row: { type: Object, required: true },
  /** The folder the row is listed in: a snoozed row shows when it comes back. */
  folder: { type: String, default: 'Inbox' },
})

const emit = defineEmits(['open'])

const unread = computed(() => !props.row.is_read)

// a missed call has no text of its own
const preview = computed(
  () =>
    props.row.last_preview ||
    (props.row.last_channel === 'Call' ? __('Missed call') : ''),
)

const time = computed(() => {
  const { row } = props
  if (props.folder !== 'Snoozed') return inboxTime(row.last_message_at)
  return row.until_reply ? __('Until reply') : inboxTime(row.snoozed_until)
})
</script>
