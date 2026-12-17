<!-- The Inbox's reading pane: the open item's record, a tab per channel it has messages on (Email, WhatsApp, Calls), and the reply on the shown tab's channel. It opens on the item's latest channel; another tab is in the query as `tab`. -->
<template>
  <div class="relative flex min-w-0 flex-1 flex-col">
    <!-- the app header's height, beside it over the list, so their lines meet -->
    <div
      class="box-content flex h-10.5 shrink-0 items-center gap-2 border-b border-outline-gray-1 px-5"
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
        <InboxSnooze
          v-if="isOwn"
          ref="snoozeMenu"
          @snooze="snooze(item, $event)"
        />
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
            @click="markDone(item)"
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

    <Tabs v-if="tabs.length > 1" v-model="tab">
      <!-- the list's folder tabs' height and spacing -->
      <TabList class="min-h-[45px] shrink-0 gap-7.5 px-5">
        <TabTrigger
          v-for="one in tabs"
          :key="one.value"
          :value="one.value"
          :iconLeft="TAB_ICONS[one.value]"
        >
          {{ tabLabels[one.value] }}
          <template #suffix="{ active }">
            <span
              class="tabular-nums"
              :class="active ? 'text-ink-gray-7' : 'text-ink-gray-5'"
            >
              {{ one.count }}
            </span>
          </template>
        </TabTrigger>
      </TabList>
    </Tabs>

    <!-- the thread's shape: a subject label, two folded cards, an open one -->
    <div
      v-if="isLoading"
      class="flex w-full flex-col gap-2 px-5 pt-5"
      aria-busy="true"
    >
      <Skeleton class="mb-1 h-3.5 w-48 rounded-1" />
      <div
        v-for="width in [220, 160]"
        :key="width"
        class="flex h-12 items-center gap-3 rounded-6 border border-outline-gray-2 px-4"
      >
        <Skeleton class="size-6 rounded-full" />
        <Skeleton class="h-2.5 w-24 rounded-1" />
        <Skeleton class="h-2.5 rounded-1" :style="{ width: `${width}px` }" />
        <span class="flex-1" />
        <Skeleton class="h-2.5 w-10 rounded-1" />
      </div>
      <div
        class="flex flex-col gap-4 rounded-6 border border-outline-gray-2 px-4 py-3"
      >
        <div class="flex items-center gap-3">
          <Skeleton class="size-10 rounded-full" />
          <div class="flex flex-col gap-2">
            <Skeleton class="h-2.5 w-32 rounded-1" />
            <Skeleton class="h-2.5 w-48 rounded-1" />
          </div>
        </div>
        <Skeleton class="h-2.5 w-full rounded-1" />
        <Skeleton class="h-2.5 w-4/5 rounded-1" />
      </div>
    </div>
    <EmptyState
      v-else-if="!tabs.length"
      inline
      centered
      class="flex-1"
      icon="lucide-inbox"
      :title="__('No messages yet')"
      :description="
        __('Emails, WhatsApp messages and calls with this {0} show up here.', [
          recordLabel,
        ])
      "
    />
    <!-- each tab keeps what the user opened in it until the item closes -->
    <KeepAlive v-else>
      <InboxEmailThread
        v-if="tab === 'email'"
        key="email"
        :emails="channelRows.email"
        :record="record"
        :user="userEmail"
        :bottomInset="composerInset"
        @changed="timeline.reload()"
      />
      <InboxChat
        v-else-if="tab === 'whatsapp'"
        key="whatsapp"
        :messages="messages"
        :senderName="senderName"
        :record="record"
      />
      <InboxCalls
        v-else
        key="calls"
        :calls="channelRows.calls"
        :notes="channelRows.notes"
        :record="record"
      />
    </KeepAlive>

    <!-- the chat's column -->
    <div v-if="replyByWhatsApp" class="w-full px-5 pb-2.5">
      <MessageInput
        ref="messageInput"
        v-bind="messages"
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
    </div>
    <p
      v-else-if="tab === 'whatsapp' && document.doc && !doc.mobile_no"
      class="px-5 pb-3 text-center text-base text-ink-gray-5"
    >
      {{ __('Add a mobile number to send WhatsApp messages.') }}
    </p>
    <RecordComposer
      v-if="document.doc"
      ref="composer"
      v-model:doc="document.doc"
      v-model:inset="composerInset"
      :doctype="record.doctype"
      :title="item.title || item.reference_name"
      :canEmail="true"
      :canComment="false"
      fullWidth
      :shown="isComposerShown"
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
import EmailTemplateIcon from '@/components/Icons/EmailTemplateIcon.vue'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import InboxCalls from '@/components/Inbox/InboxCalls.vue'
import InboxChat from '@/components/Inbox/InboxChat.vue'
import InboxEmailThread from '@/components/Inbox/InboxEmailThread.vue'
import InboxSnooze from '@/components/Inbox/InboxSnooze.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import WhatsAppTemplateSelectorModal from '@/components/Modals/WhatsAppTemplateSelectorModal.vue'
import { callEnabled } from '@/composables/telephony'
import { useInboxActions } from '@/composables/inboxActions'
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { whatsappEnabled } from '@/composables/whatsapp'
import { useDocument } from '@/data/document'
import { useRecordActivities } from '@/data/recordActivities'
import { globalStore } from '@/stores/global'
import { sessionStore } from '@/stores/session'
import { statusesStore } from '@/stores/statuses'
import { usersStore } from '@/stores/users'
import {
  channelIcon,
  channelTab,
  getPaneTabs,
  getShownTab,
  itemRoute,
} from '@/utils/inbox'
import { SHORTCUTS, getShortcutCombo } from '@/utils/shortcuts'
import { openEmail, replyDraft } from '@framework/ui/components/Composer'
import { MessageInput, useMessages } from '@whatsapp/ui'
import { Badge, Button, Skeleton, TabList, TabTrigger, Tabs } from 'frappe-ui'
import { computed, ref, useTemplateRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const props = defineProps({
  /** The open `get_items` row. */
  item: { type: Object, required: true },
})

/** `removed`: the item left the list, done or snoozed. */
const emit = defineEmits(['removed'])

const route = useRoute()
const router = useRouter()
const { $socket, makeCall } = globalStore()
const { user } = sessionStore()
const { getLeadStatus, getDealStatus } = statusesStore()
const users = usersStore()
const userEmail = computed(() => users.getUser().email || '')

const record = {
  doctype: props.item.reference_doctype,
  name: props.item.reference_name,
}
const isDeal = record.doctype === 'CRM Deal'
const recordLabel = isDeal ? __('deal') : __('lead')
const isOwn = computed(() => props.item.user === user)
const isUnassigned = computed(() => !props.item.user)
// a teammate's item is theirs to close; a done one has nothing to close
const canDone = computed(
  () => (isOwn.value || isUnassigned.value) && props.item.status !== 'Done',
)

const { document } = useDocument(record.doctype, record.name)
const doc = computed(() => document.doc || {})
// the statuses store keeps each colour as its text class
const statusDot = computed(() => {
  const status = doc.value.status
  if (!status) return null
  const found = isDeal ? getDealStatus(status) : getLeadStatus(status)
  return found?.color ? { class: found.color } : null
})

const { timeline } = useRecordActivities(record.doctype, record.name, $socket)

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

// the record's rows per channel; a call's note is among the notes
const channelRows = computed(() => {
  const rows = timeline.data || []
  const ofType = (type) => rows.filter((row) => row.type === type)
  return {
    email: ofType('email'),
    calls: ofType('call'),
    notes: ofType('note'),
  }
})
const tabs = computed(() =>
  getPaneTabs({
    email: channelRows.value.email.length,
    whatsapp: messages.messages.length,
    calls: channelRows.value.calls.length,
  }),
)
// the record page's tab icons
const TAB_ICONS = {
  email: 'lucide-mail',
  whatsapp: channelIcon('WhatsApp'),
  calls: 'lucide-phone',
}
const tabLabels = {
  email: __('Email'),
  whatsapp: __('WhatsApp'),
  calls: __('Calls'),
}

// the WhatsApp thread has loaded once it knows its service window
const isWhatsAppLoaded = computed(
  () =>
    !whatsappEnabled.value ||
    messages.serviceWindow !== null ||
    Boolean(messages.error),
)
const isLoaded = computed(
  () => Boolean(timeline.data) && isWhatsAppLoaded.value,
)

// the item's channel is the default tab and stays out of the address
const defaultTab = channelTab(props.item.last_channel)
const tab = computed({
  get: () =>
    getShownTab({
      query: route.query.tab,
      fallback: defaultTab,
      tabs: tabs.value,
      loaded: isLoaded.value,
    }),
  set: (value) =>
    router.replace({
      query: { ...route.query, tab: value === defaultTab ? undefined : value },
    }),
})
const isLoading = computed(
  () => !isLoaded.value && !tabs.value.some((one) => one.value === tab.value),
)

// the reply follows the shown tab: the email writer on Email, WhatsApp's input there, none on Calls
const isComposerShown = computed(
  () => !isLoading.value && (tab.value === 'email' || !tabs.value.length),
)
const replyByWhatsApp = computed(
  () =>
    tab.value === 'whatsapp' &&
    Boolean(doc.value.mobile_no) &&
    messages.messages.length > 0 &&
    !messages.needsAccount,
)
const composerInset = ref(0)
const showTemplates = ref(false)

// Done, Snooze and Assign to me each take the item out of this list
const { acting, markDone, snooze, assignToMe } = useInboxActions(() =>
  emit('removed', props.item.name),
)

// the solid button: the next step the item asks for, if any
const nextStep = computed(() => {
  if (isUnassigned.value)
    return {
      label: __('Assign to me'),
      icon: 'lucide-user-plus',
      onClick: () => assignToMe(props.item),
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

// R answers on the shown tab: WhatsApp's input, else a reply to the latest email
const messageInput = useTemplateRef('messageInput')
const composer = useTemplateRef('composer')
const canReply = computed(
  () =>
    Boolean(document.doc) &&
    (tab.value === 'email' || !tabs.value.length || replyByWhatsApp.value),
)
function reply() {
  if (replyByWhatsApp.value) return messageInput.value?.focus()
  const email = channelRows.value.email
    .filter((row) => !row.pending && row.data?.deliveryStatus !== 'Scheduled')
    .sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''))
    .at(-1)
  if (!email) return composer.value?.open('email')
  openEmail(
    record.doctype,
    record.name,
    replyDraft(email, userEmail.value, false),
  )
}

const snoozeMenu = useTemplateRef('snoozeMenu')
useShortcut({
  shortcut: SHORTCUTS.inboxDone,
  enabled: () => canDone.value && !acting.value,
  action: () => markDone(props.item),
})
useShortcut({
  shortcut: SHORTCUTS.inboxSnooze,
  enabled: () => isOwn.value && !acting.value,
  action: () => snoozeMenu.value?.open(),
})
useShortcut({
  shortcut: SHORTCUTS.inboxReply,
  enabled: () => canReply.value,
  action: reply,
})
</script>
