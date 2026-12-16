<!-- A WhatsApp message in the record's timeline: the whatsapp app's bubble, the customer's on the left and ours on the right. -->
<template>
  <div class="flex w-full" :class="{ 'justify-end': outgoing }">
    <MessageBubble
      :message="activity.data"
      :sender-name="thread?.senderName || __('Contact')"
      :can-reply="Boolean(thread)"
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
      @reply="thread?.messages.setReplyTo($event)"
    />
  </div>
</template>

<script setup>
import { WHATSAPP_THREAD } from '@/components/GenericRecord/timeline/whatsapp'
import { MessageBubble } from '@whatsapp/ui'
import { computed, inject } from 'vue'

const props = defineProps({
  activity: { type: Object, required: true },
  tab: { type: String, default: 'activity' },
})

// the feed's WhatsApp thread, which a reply goes to; without one a message only shows
const thread = inject(WHATSAPP_THREAD, null)

const outgoing = computed(() => props.activity.data.direction === 'Outgoing')
</script>
