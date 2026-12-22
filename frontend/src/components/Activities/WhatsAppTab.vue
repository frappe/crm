<!-- A record's WhatsApp tab: the thread with its contact, the message input and the template picker. A bubble's menu (react, reply, copy) opens on right-click, and on a phone as a sheet after a long press. On a computer the page gives it its side margins. -->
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
        v-bind="writerProps"
        row-class="activity"
        :you-label="__('You')"
        :reacted-by-label="__('Reacted by')"
        :reply-label="__('Reply')"
        :replying-to-label="__('Replying to')"
        :react-label="__('React')"
        :copy-label="__('Copy')"
        :copied-label="__('Copied')"
        :copy-failed-label="
          __('Could not copy. Select the text and copy it instead.')
        "
        :message-actions-label="__('Message actions')"
        :phone="isPhone"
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
        @reply="replyTo"
        @react="({ messageName, emoji }) => messages.react(messageName, emoji)"
      >
        <!-- a writer the record knows opens their card on a computer; an unknown number has none -->
        <template #sender="{ message, label }">
          <PersonHoverCard
            v-if="!isPhone && getWriterPerson(message, people)"
            :person="{ label, phone: message.sender_phone }"
          >
            {{ label }}
          </PersonHoverCard>
          <template v-else>{{ label }}</template>
        </template>
        <!--
          Incoming only. WhatsApp sends from one shared business number and the message
          carries no owner, so an outgoing avatar could only be a guess at which agent
          sent it.
        -->
        <template v-if="!isTinted" #avatar="{ message }">
          <Avatar
            v-if="message.direction === 'Incoming'"
            size="lg"
            :label="senderName"
            :image="doc?.image"
          />
        </template>
        <!-- the writer's avatar opens each run; the run's later bubbles keep its lane -->
        <template v-else-if="namesWriters" #avatar="{ message, startsRun }">
          <template v-if="message.direction === 'Incoming'">
            <Avatar
              v-if="startsRun"
              size="md"
              :label="getWriterAvatar(message, people).label"
              :image="getWriterAvatar(message, people).image"
            />
            <div v-else class="size-6" />
          </template>
        </template>
      </MessageList>
      <div
        v-else-if="messages.needsAccount && !holder"
        class="flex flex-1 flex-col px-3 sm:px-0"
      >
        <div class="min-h-12 grow" />
        <AccountChooser
          v-bind="accountChooserProps"
          v-on="accountChooserEvents"
        />
        <div class="min-h-12 grow-[2]" />
      </div>
      <EmptyState
        v-else-if="!hasMobileNumber"
        inline
        :name="__('WhatsApp')"
        :title="__('No mobile number')"
        :description="
          canAddMobileNumber
            ? __('Add a mobile number to start a WhatsApp conversation.')
            : __(
                'Add a primary contact to this deal to message them on WhatsApp.',
              )
        "
        :icon="WhatsAppIcon"
      >
        <template v-if="canAddMobileNumber" #actions>
          <Button
            variant="solid"
            icon-left="lucide-plus"
            :label="__('Add mobile number')"
            @click="showAddMobileNumber = true"
          />
        </template>
      </EmptyState>
      <EmptyState
        v-else-if="holder && !messages.loading"
        inline
        :name="__('WhatsApp')"
        :title="
          holder.readable
            ? __('Conversation continued on another {0}', [holderKind])
            : __('Conversation continued on another record')
        "
        :description="
          holder.readable
            ? ''
            : __('Replies to this number arrive on a record you cannot open.')
        "
        icon="lucide-messages-circle"
      >
        <template v-if="holder.readable" #description>
          {{ emptyText[0]
          }}<router-link
            :to="holderRoute"
            class="text-p-base-medium text-ink-gray-8 hover:underline"
            >{{ holder.title }}</router-link
          >{{ emptyText[1] }}
        </template>
        <template v-if="holder.readable" #actions>
          <Link
            v-if="dealContacts"
            value=""
            doctype="Contact"
            :groups="dealContactGroups(doc?.organization)"
            @change="(contact) => contact && dealContacts.makePrimary(contact)"
          >
            <template #target="{ togglePopover }">
              <Button :label="__('Change contact')" @click="togglePopover()" />
            </template>
          </Link>
          <Button
            v-else
            :label="__('Change mobile number')"
            @click="showChangeMobileNumber = true"
          />
          <Button
            variant="solid"
            :label="__('Move chat to this {0}', [recordKind])"
            @click="moveHere"
          />
        </template>
      </EmptyState>
      <!-- a conversation can only start with a template, so an empty one has no composer -->
      <EmptyState
        v-else-if="messages.account && !messages.loading"
        inline
        :name="__('WhatsApp')"
        :title="__('No WhatsApp messages yet')"
        :description="__('Send a template to start the conversation.')"
        :icon="WhatsAppIcon"
      >
        <template #actions>
          <Button
            v-if="messages.chosenAccount"
            :label="__('Change number')"
            @click="messages.clearAccount"
          />
          <Button variant="solid" @click="showTemplates = true">
            <template #prefix>
              <EmailTemplateIcon class="h-4 w-4" />
            </template>
            <span>{{ __('Send Template') }}</span>
          </Button>
        </template>
      </EmptyState>
    </div>
    <div
      v-if="isRecipientKnown && !recipient && messages.messages.length"
      class="mx-3 mb-2.5 flex items-center gap-2 rounded-6 bg-surface-gray-2 px-3 py-2 text-sm text-ink-gray-7 sm:mx-0"
    >
      <span
        class="lucide-info size-4 shrink-0 text-ink-amber-5"
        aria-hidden="true"
      />
      {{ __('Add a mobile number to send WhatsApp messages.') }}
    </div>
    <div
      v-else-if="holder && messages.messages.length"
      class="mx-3 mb-2.5 flex items-center gap-2 rounded-6 bg-surface-gray-2 px-3 py-2 text-sm text-ink-gray-7 sm:mx-0"
    >
      <span
        class="lucide-info size-4 shrink-0 text-ink-amber-5"
        aria-hidden="true"
      />
      <p v-if="holder.readable" class="min-w-0 flex-1 text-p-sm">
        {{ holderText[0]
        }}<router-link
          :to="holderRoute"
          class="text-p-sm-medium text-ink-gray-8 hover:underline"
          >{{ holder.title }}</router-link
        >{{ holderText[1] }}
      </p>
      <p v-else class="min-w-0 flex-1 text-p-sm">
        {{
          __(
            'This number is already in a chat on a record you cannot open, so its replies arrive there.',
          )
        }}
      </p>
      <Button
        v-if="holder.readable"
        size="sm"
        :label="__('Move chat to this {0}', [recordKind])"
        @click="moveHere"
      />
    </div>
    <template
      v-else-if="
        chatChecked && messages.messages.length && !messages.needsAccount
      "
    >
      <WhatsAppToLine
        v-if="chatRows.length > 1"
        class="mb-1"
        :rows="chatRows"
        :recipient="recipient"
        :people="people"
        :doctype="doctype"
        @pick="pickChat"
      />
      <MessageInput
        ref="messageInput"
        v-bind="{ ...messages, ...chatWindowProps }"
        class="mx-3 mb-2.5 sm:mx-0"
        :sender-name="replyWriterName"
        :placeholder="__('Message {0}…', [recipientName])"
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
        <template #leading-actions>
          <Button
            variant="ghost"
            :tooltip="__('Send Template')"
            :icon="EmailTemplateIcon"
            @click="showTemplates = true"
          />
        </template>
      </MessageInput>
    </template>
    <AccountChooser
      v-else-if="messages.messages.length"
      class="mx-3 mb-2.5 border-t border-outline-gray-1 sm:mx-0"
      v-bind="accountChooserProps"
      v-on="accountChooserEvents"
    />
    <WhatsAppTemplateSelectorModal
      v-if="whatsappEnabled"
      v-model="showTemplates"
      :doctype="doctype"
      :docname="docname"
      :doc="doc"
      :to="recipient"
      :account="messages.account"
      @sent="onTemplateSent"
    />
    <AddMobileNumberModal
      v-if="whatsappEnabled && !dealContacts"
      v-model="showChangeMobileNumber"
      :document="document"
      :title="__('Change mobile number')"
    />
    <AddMobileNumberModal
      v-if="whatsappEnabled"
      v-model="showAddMobileNumber"
      :document="document"
      :contact="primaryContact"
      @saved="onMobileNumberAdded"
    />
  </div>
</template>

<script setup>
import Link from '@/components/Controls/Link.vue'
import EmailTemplateIcon from '@/components/Icons/EmailTemplateIcon.vue'
import WhatsAppIcon from '@/components/Icons/WhatsAppIcon.vue'
import PersonHoverCard from '@/components/Inbox/PersonHoverCard.vue'
import WhatsAppToLine from '@/components/Activities/WhatsAppToLine.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import AddMobileNumberModal from '@/components/Modals/AddMobileNumberModal.vue'
import WhatsAppTemplateSelectorModal from '@/components/Modals/WhatsAppTemplateSelectorModal.vue'
import { useDealContacts } from '@/composables/dealContacts'
import { useChatElsewhere } from '@/composables/whatsappChatElsewhere'
import { provideRecordPeople, useRecordPeople } from '@/composables/inboxPeople'
import { isPhone } from '@/composables/phone'
import {
  findChatRow,
  getChatName,
  getRecipientName,
  getWriterAvatar,
  getWriterName,
  getWriterPerson,
  useRecordMessages,
} from '@/composables/recordMessages'
import { focusWhatsAppMessage, whatsappEnabled } from '@/composables/whatsapp'
import { useDocument } from '@/data/document'
import { dealContactGroups } from '@/utils/fieldTransforms'
import {
  AccountChooser,
  MessageInput,
  MessageList,
  useMessages,
} from '@whatsapp/ui'
import { useTelemetry } from '@framework/ui/telemetry'
import { Avatar, Button, toast } from 'frappe-ui'
import { computed, nextTick, ref, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  docname: { type: String, required: true },
  doc: { type: Object, default: null },
  /** The tab it fills, as a page gives a script tab's component. */
  tab: { type: Object, default: null },
  /** The record's `useRecordMessages`, when the page already loads it (the Inbox counts the messages for its tab). */
  recordMessages: { type: Object, default: null },
})

// The tinted look (green, bubbles from one side 2px apart) has no room for avatars. It is
// the default from the whatsapp release that has `variant`; `@whatsapp/ui` is built from
// the sibling whatsapp checkout or WHATSAPP_TAG, and an older one keeps the avatars.
const isTinted = 'variant' in (MessageList.props || {})
// names each writer from the whatsapp release that has `getSenderName`; an older one ignores the slot
const namesWriters = 'getSenderName' in (MessageList.props || {})

const { capture } = useTelemetry()
const threadEl = ref(null)
const messageInput = ref(null)
const showTemplates = ref(false)
const showAddMobileNumber = ref(false)
const showChangeMobileNumber = ref(false)
const hasMobileNumber = computed(() => Boolean(props.doc?.mobile_no))

const { document } = useDocument(props.doctype, props.docname)
const dealContacts =
  props.doctype === 'CRM Deal' ? useDealContacts(props.docname) : null
// a deal copies its number from the primary contact, so the number is added there
const primaryContact = computed(
  () =>
    dealContacts?.contacts.data?.find((contact) => contact.is_primary)?.name ||
    '',
)
const canAddMobileNumber = computed(
  () => props.doctype === 'CRM Lead' || Boolean(primaryContact.value),
)

function onMobileNumberAdded() {
  if (dealContacts) dealContacts.reload()
}

const senderName = computed(
  () =>
    [props.doc?.first_name, props.doc?.last_name].filter(Boolean).join(' ') ||
    props.doc?.lead_name ||
    props.doc?.mobile_no ||
    __('Contact'),
)

// the Inbox pane gives its people; on the record page the tab gives its own
const people =
  useRecordPeople() ||
  provideRecordPeople(
    { doctype: props.doctype, name: props.docname },
    computed(() => props.doc || {}),
  )
// a deal's contacts name its writers; the tab loads them anyway
people.load()
const writerProps = namesWriters
  ? { getSenderName: (message) => getWriterName(message, people) }
  : {}

const {
  messages,
  recipient,
  isRecipientKnown,
  chatRows,
  chatWindow,
  pickChat,
  replyTo,
} =
  props.recordMessages ||
  useRecordMessages(useMessages, props.doctype, props.docname, () => props.doc)
// with the To line, the chosen chat's name; the record's mobile number goes by the record's
const recipientName = computed(() => {
  const row = findChatRow(chatRows.value, recipient.value)
  if (row && !row.isMobile) return getChatName(row, people)
  return getRecipientName(
    messages.messages,
    recipient.value,
    people,
    senderName.value,
  )
})
// with the To line, the composer follows the chosen person's own 24-hour window
const chatWindowProps = computed(() => {
  const own = chatWindow.value
  if (!own) return {}
  return {
    serviceWindow: own,
    disabled: messages.disabled || own.status !== 'open',
    windowClosedLabel: __(
      'The 24-hour window with {0} has closed. Send a template to reopen it.',
      [recipientName.value],
    ),
    windowUnopenedLabel: __(
      'Send a template to start the conversation with {0}.',
      [recipientName.value],
    ),
  }
})
// the reply preview names whoever wrote the message being answered
const replyWriterName = computed(
  () =>
    (messages.replyTo && getWriterName(messages.replyTo, people)) ||
    senderName.value,
)

// the server looks up the chat of the saved number, not the one being edited
const savedNumber = computed(() =>
  whatsappEnabled.value
    ? (document.originalDoc ?? props.doc)?.mobile_no || ''
    : '',
)
const {
  holder,
  holderKind,
  holderRoute,
  holderText,
  emptyText,
  recordKind,
  checked: chatChecked,
  moveHere,
} = useChatElsewhere({
  doctype: props.doctype,
  docname: props.docname,
  number: savedNumber,
  onMoved: () => messages.reload(),
})
const accountChooserProps = computed(() => ({
  accounts: messages.accounts,
  recipientName: recipientName.value,
  titleLabel: __('Message {0} on WhatsApp', ['{0}']),
  descriptionLabel: __(
    'Choose the number to send from. Replies come back to the same number.',
  ),
  defaultAccount: messages.defaultAccount,
  canSetDefault: messages.canSetDefault,
  defaultLabel: __('Default'),
  setDefaultLabel: __('Use this number by default'),
}))
const accountChooserEvents = {
  setDefault: (name) => messages.setDefaultAccount(name),
  choose: (name) => messages.chooseAccount(name),
}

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
