<!-- A record's WhatsApp tab: the thread with its contact, the message input and the template picker. On a computer the page gives it its side margins. -->
<template>
  <div class="flex h-full min-h-0 flex-1 flex-col">
    <div ref="threadEl" class="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <!-- `['{0}']` keeps the placeholder for MessageList: `__` throws on a placeholder without values -->
      <MessageList
        v-if="messages.messages.length"
        class="px-3 pb-4 sm:px-0"
        :messages="messages.messages"
        :loading="messages.loading"
        :sender-name="senderName"
        row-class="activity"
        :you-label="__('You')"
        :reacted-by-label="__('Reacted by')"
        :reply-label="__('Reply')"
        :replying-to-label="__('Replying to')"
        :react-label="__('React')"
        :failed-message-label="__('Failed to send message')"
        :today-label="__('Today')"
        :yesterday-label="__('Yesterday')"
        :flow-submitted-label="__('Form submitted')"
        :flow-sensitive-label="
          __('Hidden: the form marks this answer as sensitive')
        "
        :flow-yes-label="__('Yes')"
        :flow-no-label="__('No')"
        :flow-one-file-label="__('1 file')"
        :flow-files-label="__('{0} files', ['{0}'])"
        @reply="messages.setReplyTo"
        @react="({ messageName, emoji }) => messages.react(messageName, emoji)"
      >
        <!--
          Incoming only. WhatsApp sends from one shared business number and the message
          carries no owner, so an outgoing avatar could only be a guess at which agent
          sent it.
        -->
        <template #avatar="{ message }">
          <Avatar
            v-if="message.direction === 'Incoming'"
            size="lg"
            :label="senderName"
            :image="doc?.image"
          />
        </template>
      </MessageList>
      <EmptyState
        v-else-if="!messages.loading"
        inline
        :name="__('WhatsApp')"
        :title="emptyState.title"
        :description="emptyState.description"
        :icon="WhatsAppIcon"
      />
    </div>
    <div
      v-if="!hasMobileNumber"
      class="mx-3 mb-2.5 flex items-center gap-2 rounded-6 bg-surface-gray-2 px-3 py-2 text-sm text-ink-gray-7 sm:mx-0"
    >
      <span
        class="lucide-info size-4 shrink-0 text-ink-amber-5"
        aria-hidden="true"
      />
      {{ __('Add a mobile number to send WhatsApp messages.') }}
    </div>
    <MessageInput
      v-else
      ref="messageInput"
      v-bind="messages"
      class="mx-3 mb-2.5 sm:mx-0"
      :sender-name="senderName"
      :placeholder="__('Type your message here...')"
      :you-label="__('You')"
      :upload-document-label="__('Upload Document')"
      :upload-image-label="__('Upload Image')"
      :upload-video-label="__('Upload Video')"
      :caption-placeholder="__('Add a caption...')"
      :send-label="__('Send')"
      :replying-to-label="__('Replying to')"
      :dismiss-reply-label="__('Dismiss reply')"
      @send="onSent"
    >
      <template v-if="templateButton" #leading-actions>
        <Button
          variant="ghost"
          :tooltip="__('Send Template')"
          :icon="EmailTemplateIcon"
          @click="showTemplates = true"
        />
      </template>
    </MessageInput>
    <WhatsAppTemplateSelectorModal
      v-if="whatsappEnabled"
      v-model="showTemplates"
      :doctype="doctype"
      :docname="docname"
      :doc="doc"
      :to="doc?.mobile_no"
      @sent="onTemplateSent"
    />
  </div>
</template>

<script setup>
import EmailTemplateIcon from '@/components/Icons/EmailTemplateIcon.vue'
import WhatsAppIcon from '@/components/Icons/WhatsAppIcon.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import WhatsAppTemplateSelectorModal from '@/components/Modals/WhatsAppTemplateSelectorModal.vue'
import {
  focusWhatsAppMessage,
  showWhatsAppTemplates as showTemplates,
  whatsappEnabled,
} from '@/composables/whatsapp'
import { MessageInput, MessageList, useMessages } from '@whatsapp/ui'
import { useTelemetry } from '@framework/ui/telemetry'
import { Avatar, Button, toast } from 'frappe-ui'
import { computed, nextTick, ref, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  docname: { type: String, required: true },
  doc: { type: Object, default: null },
  /** The tab it fills, as a page gives a script tab's component. */
  tab: { type: Object, default: null },
  /** A Send template button in the message box, for a page with no tab action. */
  templateButton: { type: Boolean, default: true },
})

const { capture } = useTelemetry()
const threadEl = ref(null)
const messageInput = ref(null)
const hasMobileNumber = computed(() => Boolean(props.doc?.mobile_no))

const references = computed(() => {
  const list = [[props.doctype, props.docname]]
  // a Deal also shows the messages logged against the Lead it was converted from
  if (props.doctype === 'CRM Deal' && props.doc?.lead)
    list.push(['CRM Lead', props.doc.lead])
  return list
})

const senderName = computed(
  () =>
    [props.doc?.first_name, props.doc?.last_name].filter(Boolean).join(' ') ||
    props.doc?.lead_name ||
    props.doc?.mobile_no ||
    __('Contact'),
)

const messages = useMessages({
  references,
  to: () => props.doc?.mobile_no,
  enabled: whatsappEnabled,
})

const emptyState = computed(() =>
  hasMobileNumber.value
    ? {
        title: __('No WhatsApp messages yet'),
        description: __('Messages with this contact show up here.'),
      }
    : {
        title: __('No mobile number'),
        description: __(
          'Add a mobile number to start a WhatsApp conversation.',
        ),
      },
)

watch(
  () => messages.error,
  (error) => {
    if (error) toast.error(error.messages?.[0] || error.message || __('Error'))
  },
)

// the newest message is at the foot
watch(
  () => messages.messages.length,
  () => nextTick(scrollToLatest),
  { immediate: true },
)

// Activity's WhatsApp message opens this tab to write one
watch(
  () => focusWhatsAppMessage.value && messageInput.value,
  (input) => {
    if (!input) return
    focusWhatsAppMessage.value = false
    input.focus?.()
  },
  { immediate: true, flush: 'post' },
)

function scrollToLatest() {
  const el = threadEl.value
  if (el) el.scrollTop = el.scrollHeight
}

function onTemplateSent() {
  capture('send_whatsapp_template', { doctype: props.doctype })
  messages.reload()
}

function onSent(payload) {
  capture(payload.attach ? 'whatsapp_upload_file' : 'whatsapp_send_message')
  nextTick(scrollToLatest)
}
</script>
