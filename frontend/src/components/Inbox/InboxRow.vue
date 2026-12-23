<!-- One Inbox item on two lines: channel, record, the emails in its thread and time, then who wrote the latest message (when not the row's own person) and what it says and, in a list of others' items, who holds it. Unread shows by weight only. The open row's surface is a step lighter than the List's own, a step over hover. -->
<template>
  <ListRow
    :value="row.name"
    :route="route"
    :data-item="row.name"
    class="group data-[state=active]:bg-surface-gray-2"
  >
    <!-- on the title's line -->
    <ListCell class="self-stretch pt-2.5">
      <span class="flex h-5 items-center self-start">
        <Icon
          :icon="channelIcon(row.last_channel)"
          class="size-4 text-ink-gray-6"
          :aria-label="row.last_channel"
        />
      </span>
    </ListCell>
    <ListCell class="flex-col items-stretch gap-1 text-base">
      <div class="flex h-5 items-center gap-2">
        <span class="flex min-w-0 flex-1 items-center gap-1.5">
          <span
            class="min-w-0 truncate"
            :class="unread ? 'font-medium text-ink-gray-9' : 'text-ink-gray-8'"
          >
            {{ getRowTitle(row) }}
          </span>
          <Tooltip
            v-if="row.email_count > 1"
            :text="__('{0} emails in this thread', [row.email_count])"
          >
            <span
              class="flex shrink-0 items-center gap-1 tabular-nums text-ink-gray-6"
            >
              <LucideMessagesSquare class="size-3.5" aria-hidden="true" />
              {{ row.email_count > 99 ? '99+' : row.email_count }}
            </span>
          </Tooltip>
        </span>
        <span
          class="shrink-0 whitespace-nowrap text-sm tabular-nums"
          :class="unread ? 'text-ink-gray-8' : 'text-ink-gray-5'"
        >
          {{ time }}
        </span>
      </div>
      <div class="flex h-5 items-center gap-2">
        <span class="min-w-0 flex-1 truncate text-ink-gray-6">
          <span v-if="senderName" class="text-ink-gray-7">
            {{ __('{0}:', [senderName]) }}
          </span>
          {{ preview }}
        </span>
        <InboxHolders v-if="holders.length" :users="holders" />
      </div>
    </ListCell>
  </ListRow>
</template>

<script setup>
import Icon from '@/components/Icon.vue'
import InboxHolders from '@/components/Inbox/InboxHolders.vue'
import {
  channelIcon,
  getRowSenderName,
  getRowTitle,
  getSnoozedTime,
  inboxTime,
} from '@/utils/inbox'
import { Tooltip } from 'frappe-ui'
import LucideMessagesSquare from '~icons/lucide/messages-square'
import { ListCell, ListRow } from 'frappe-ui/list'
import { computed } from 'vue'

const props = defineProps({
  /** A `get_items` row. */
  row: { type: Object, required: true },
  /** Where the row goes: the Inbox with this item open. */
  route: { type: Object, required: true },
  /** The folder the row is listed in: a snoozed row shows when it comes back. */
  folder: { type: String, default: 'Inbox' },
  /** The users holding the row's record, shown in a list of others' items. */
  holders: { type: Array, default: () => [] },
})

const unread = computed(() => !props.row.is_read)

// a missed call has no text of its own
const senderName = computed(() => getRowSenderName(props.row))

const preview = computed(
  () =>
    props.row.last_preview ||
    (props.row.last_channel === 'Call' ? __('Missed call') : ''),
)

const time = computed(() =>
  props.folder === 'Snoozed'
    ? getSnoozedTime(props.row)
    : inboxTime(props.row.last_message_at),
)
</script>
