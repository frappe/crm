<!-- The Inbox's reading pane: the open item's record, its emails, WhatsApp messages and calls in one feed, and the reply. -->
<template>
  <div class="relative flex min-w-0 flex-1 flex-col">
    <div
      class="flex min-h-[45px] shrink-0 items-center gap-2 border-b border-outline-gray-1 pl-5 pr-3"
    >
      <h2 class="min-w-0 truncate text-lg font-semibold text-ink-gray-9">
        {{ item.title || item.reference_name }}
      </h2>
      <Badge v-if="doc.status" variant="subtle" :label="doc.status">
        <template v-if="statusDot" #prefix>
          <IndicatorIcon v-bind="statusDot" />
        </template>
      </Badge>
      <div class="ml-auto flex shrink-0 items-center gap-2">
        <Button
          variant="ghost"
          icon="lucide-external-link"
          :tooltip="__('Open {0}', [recordLabel])"
          :route="itemRoute(item)"
        />
        <InboxSnooze v-if="isOwn" ref="snoozeMenu" @snooze="snooze" />
        <ShortcutTooltip
          v-if="canDone"
          :label="__('Done')"
          :combo="getShortcutCombo(SHORTCUTS.inboxDone)"
        >
          <Button
            variant="subtle"
            iconLeft="lucide-check"
            :label="__('Done')"
            :loading="acting"
            @click="markDone"
          />
        </ShortcutTooltip>
        <Button
          v-if="nextStep"
          variant="solid"
          :iconLeft="nextStep.icon"
          :label="nextStep.label"
          :loading="isUnassigned && acting"
          @click="nextStep.onClick"
        />
      </div>
    </div>

    <RecordTimeline
      :doctype="record.doctype"
      :name="record.name"
      :activities="feed"
      :loading="timeline.loading && !timeline.data"
      :paginate="paginate"
      tab="inbox"
      :label="__('Conversation')"
      icon="lucide-inbox"
      :bottomInset="replyByWhatsApp ? 0 : composerInset"
    />

    <MessageInput
      v-if="replyByWhatsApp"
      ref="messageInput"
      v-bind="messages"
      class="mx-5 mb-2.5"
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
    <RecordComposer
      v-else-if="document.doc"
      ref="composer"
      v-model:doc="document.doc"
      v-model:inset="composerInset"
      :doctype="record.doctype"
      :title="item.title || item.reference_name"
      :canEmail="true"
      :shown="true"
      @sent="timeline.reload()"
    />
    <WhatsAppTemplateSelectorModal
      v-if="replyByWhatsApp"
      v-model="showTemplates"
      :doctype="record.doctype"
      :docname="record.name"
      :doc="doc"
      :to="doc.mobile_no"
      :account="messages.account"
      @sent="messages.reload()"
    />
  </div>
</template>

<script setup>
import RecordComposer from '@/components/GenericRecord/RecordComposer.vue'
import RecordTimeline from '@/components/GenericRecord/RecordTimeline.vue'
import {
  WHATSAPP_THREAD,
  toWhatsAppRow,
} from '@/components/GenericRecord/timeline/whatsapp'
import EmailTemplateIcon from '@/components/Icons/EmailTemplateIcon.vue'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import InboxSnooze from '@/components/Inbox/InboxSnooze.vue'
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import WhatsAppTemplateSelectorModal from '@/components/Modals/WhatsAppTemplateSelectorModal.vue'
import { callEnabled } from '@/composables/telephony'
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { whatsappEnabled } from '@/composables/whatsapp'
import { useDocument } from '@/data/document'
import { useRecordActivities } from '@/data/recordActivities'
import { globalStore } from '@/stores/global'
import { sessionStore } from '@/stores/session'
import { statusesStore } from '@/stores/statuses'
import { usersStore } from '@/stores/users'
import { itemRoute } from '@/utils/inbox'
import { SHORTCUTS, getShortcutCombo } from '@/utils/shortcuts'
import { openEmail, replyDraft } from '@framework/ui/components/Composer'
import { MessageInput, useMessages } from '@whatsapp/ui'
import { Badge, Button, call, toast } from 'frappe-ui'
import { computed, provide, ref, useTemplateRef } from 'vue'

const props = defineProps({
  /** The open `get_items` row. */
  item: { type: Object, required: true },
})

/** `removed`: the item left the list, done or snoozed. */
const emit = defineEmits(['removed'])

const { $socket, makeCall } = globalStore()
const { user } = sessionStore()
const { getLeadStatus, getDealStatus } = statusesStore()

const record = {
  doctype: props.item.reference_doctype,
  name: props.item.reference_name,
}
const isDeal = record.doctype === 'CRM Deal'
const recordLabel = isDeal ? __('deal') : __('lead')
const isOwn = computed(() => props.item.user === user)
const isUnassigned = computed(() => !props.item.user)
// a teammate's item is theirs to close
const canDone = computed(() => isOwn.value || isUnassigned.value)

const { document } = useDocument(record.doctype, record.name)
const doc = computed(() => document.doc || {})
// the statuses store keeps each colour as its text class
const statusDot = computed(() => {
  const status = doc.value.status
  if (!status) return null
  const found = isDeal ? getDealStatus(status) : getLeadStatus(status)
  return found?.color ? { class: found.color } : null
})

const { timeline, paginate } = useRecordActivities(
  record.doctype,
  record.name,
  $socket,
)

// a deal also has the messages logged on the lead it was converted from
const references = computed(() => {
  const list = [[record.doctype, record.name]]
  if (isDeal && doc.value.lead) list.push(['CRM Lead', doc.value.lead])
  return list
})
const messages = useMessages({
  references,
  to: () => doc.value.mobile_no,
  enabled: whatsappEnabled,
})
const senderName = computed(
  () =>
    [doc.value.first_name, doc.value.last_name].filter(Boolean).join(' ') ||
    doc.value.lead_name ||
    doc.value.mobile_no ||
    __('Contact'),
)
provide(WHATSAPP_THREAD, {
  messages,
  get senderName() {
    return senderName.value
  },
})

// one feed: the record's emails and calls, and its WhatsApp thread
const FEED_TYPES = ['email', 'call']
const feed = computed(() =>
  [
    ...(timeline.data || []).filter((row) => FEED_TYPES.includes(row.type)),
    ...messages.messages.map(toWhatsAppRow),
  ].sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || '')),
)

// the reply goes back by the channel the item came in on
const replyByWhatsApp = computed(
  () =>
    props.item.last_channel === 'WhatsApp' &&
    Boolean(doc.value.mobile_no) &&
    messages.messages.length > 0 &&
    !messages.needsAccount,
)
const composerInset = ref(0)
const showTemplates = ref(false)

// Done, Snooze and Assign to me each take the item out of this list
const acting = ref(false)
async function act(method, params) {
  if (acting.value) return
  acting.value = true
  try {
    await call(method, params)
    emit('removed', props.item.name)
    return true
  } catch (error) {
    toast.error(error.messages?.[0] || error.message || __('Error'))
  } finally {
    acting.value = false
  }
}

const markDone = () =>
  act('crm.api.inbox.mark_done', { items: [props.item.name] })
const snooze = ({ until, untilReply }) =>
  act('crm.api.inbox.snooze', {
    items: [props.item.name],
    until,
    until_reply: untilReply,
  })

// the assignment replaces the Unassigned item with one of the user's own
async function assignToMe() {
  const assigned = await act('frappe.desk.form.assign_to.add', {
    doctype: record.doctype,
    name: record.name,
    assign_to: [user],
  })
  if (assigned) toast.success(__('Assigned to you'))
}

// the solid button: the next step the item asks for, if any
const nextStep = computed(() => {
  if (isUnassigned.value)
    return {
      label: __('Assign to me'),
      icon: 'lucide-user-plus',
      onClick: assignToMe,
    }
  const callBack =
    isOwn.value &&
    props.item.last_channel === 'Call' &&
    callEnabled.value &&
    doc.value.mobile_no
  if (callBack)
    return {
      label: __('Call back'),
      icon: 'lucide-phone',
      onClick: () => makeCall(doc.value.mobile_no),
    }
  return null
})

// R answers on the item's channel: WhatsApp, else a reply to the latest email
const messageInput = useTemplateRef('messageInput')
const composer = useTemplateRef('composer')
function reply() {
  if (replyByWhatsApp.value) return messageInput.value?.focus()
  const email = feed.value.findLast(
    (row) =>
      row.type === 'email' &&
      !row.pending &&
      row.data?.deliveryStatus !== 'Scheduled',
  )
  if (!email) return composer.value?.open('email')
  const { email: address } = usersStore().getUser()
  openEmail(record.doctype, record.name, replyDraft(email, address, false))
}

const snoozeMenu = useTemplateRef('snoozeMenu')
useShortcut({
  shortcut: SHORTCUTS.inboxDone,
  enabled: () => canDone.value && !acting.value,
  action: markDone,
})
useShortcut({
  shortcut: SHORTCUTS.inboxSnooze,
  enabled: () => isOwn.value && !acting.value,
  action: () => snoozeMenu.value?.open(),
})
useShortcut({
  shortcut: SHORTCUTS.inboxReply,
  enabled: () => Boolean(document.doc),
  action: reply,
})
</script>
