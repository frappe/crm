<!-- One Inbox item on one line: channel, record and latest message, time. Unread shows by weight only. The open row's surface is a step lighter than the List's own, a step over hover. -->
<template>
  <ListRow
    :value="row.name"
    :route="route"
    :data-item="row.name"
    class="data-[state=active]:bg-surface-gray-2"
  >
    <ListCell>
      <Icon
        :icon="channelIcon(row.last_channel)"
        class="size-4 text-ink-gray-6"
        :aria-label="row.last_channel"
      />
    </ListCell>
    <ListCell class="gap-2 text-base">
      <span
        class="max-w-[55%] shrink-0 truncate"
        :class="unread ? 'font-medium text-ink-gray-9' : 'text-ink-gray-7'"
      >
        {{ row.title || row.reference_name }}
      </span>
      <span class="min-w-0 flex-1 truncate text-ink-gray-6">
        {{ preview }}
      </span>
    </ListCell>
    <ListCell
      class="justify-end whitespace-nowrap text-base tabular-nums"
      :class="unread ? 'text-ink-gray-9' : 'text-ink-gray-6'"
    >
      {{ time }}
    </ListCell>
  </ListRow>
</template>

<script setup>
import Icon from '@/components/Icon.vue'
import { channelIcon, inboxTime } from '@/utils/inbox'
import { ListCell, ListRow } from 'frappe-ui/list'
import { computed } from 'vue'

const props = defineProps({
  /** A `get_items` row. */
  row: { type: Object, required: true },
  /** Where the row goes: the Inbox with this item open. */
  route: { type: Object, required: true },
  /** The folder the row is listed in: a snoozed row shows when it comes back. */
  folder: { type: String, default: 'Inbox' },
})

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
