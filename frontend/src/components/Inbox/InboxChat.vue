<!-- The Inbox pane's WhatsApp tab: the record's thread as the whatsapp app's bubbles, the customer's on the left and ours on the right, under a label for each day. Opens at the newest message. Right-click a bubble for Reply, Create a task and Copy text. -->
<template>
  <ScrollArea ref="scrollArea" class="min-h-0 flex-1">
    <div class="mx-auto flex w-full max-w-3xl flex-col px-5 py-4">
      <template v-for="day in days" :key="day.day">
        <div class="py-3 text-center text-sm font-medium text-ink-gray-5">
          {{ day.label }}
        </div>
        <!-- same-side bubbles sit close; a change of side gets room -->
        <ActionContextMenu
          v-for="(message, index) in day.messages"
          :key="message.name"
          :groups="menuOf(message)"
          :title="__('Message')"
        >
          <div
            class="flex w-full"
            :class="{
              'justify-end': message.direction === 'Outgoing',
              'mt-0.5': index && sameSide(day.messages, index),
              'mt-2.5': index && !sameSide(day.messages, index),
            }"
          >
            <MessageBubble
              :message="message"
              :sender-name="senderName"
              :you-label="__('You')"
              :reacted-by-label="__('Reacted by')"
              :reply-label="__('Reply')"
              :replying-to-label="__('Replying to')"
              :failed-message-label="__('Failed to send message')"
              :flow-submitted-label="__('Form submitted')"
              :flow-sensitive-label="
                __('Hidden: the form marks this answer as sensitive')
              "
              :flow-yes-label="__('Yes')"
              :flow-no-label="__('No')"
              :flow-one-file-label="__('1 file')"
              :flow-files-label="__('{0} files', ['{0}'])"
              @reply="messages.setReplyTo($event)"
            />
          </div>
        </ActionContextMenu>
      </template>
    </div>
  </ScrollArea>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { openActivityForm } from '@/data/recordActivities'
import { copyToClipboard, htmlToText } from '@/utils'
import { groupMessagesByDay } from '@/utils/inbox'
import { MessageBubble } from '@whatsapp/ui'
import { ScrollArea } from 'frappe-ui'
import { computed, nextTick, onActivated, onMounted, ref, watch } from 'vue'

const props = defineProps({
  /** The thread's useMessages controller. */
  messages: { type: Object, required: true },
  /** The customer's name, on their bubbles' replies. */
  senderName: { type: String, required: true },
  /** The record, `{ doctype, name }`, a task is made for. */
  record: { type: Object, required: true },
})

const sameSide = (messages, index) =>
  messages[index].direction === messages[index - 1].direction

// a reply quotes WhatsApp's id for the message, which a message not taken yet has not
function menuOf(message) {
  return [
    message.message_id && {
      items: [
        {
          label: __('Reply'),
          icon: 'lucide-reply',
          onClick: () => props.messages.setReplyTo(message),
        },
      ],
    },
    {
      items: [
        {
          label: __('Create a task'),
          icon: 'lucide-square-check',
          onClick: () =>
            openActivityForm('task', props.record.doctype, props.record.name),
        },
      ],
    },
    message.message && {
      items: [
        {
          label: __('Copy text'),
          icon: 'lucide-copy',
          onClick: () => copyToClipboard(htmlToText(message.message)),
        },
      ],
    },
  ].filter(Boolean)
}

const days = computed(() => groupMessagesByDay(props.messages.messages))

const scrollArea = ref(null)
async function showNewest() {
  await nextTick()
  const viewport = scrollArea.value?.viewportElement
  if (viewport) viewport.scrollTop = viewport.scrollHeight
}
onMounted(showNewest)
onActivated(showNewest)
watch(() => props.messages.messages.length, showNewest)
</script>
