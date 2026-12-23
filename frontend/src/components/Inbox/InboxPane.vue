<!-- The Inbox's reading pane: the open item's record, a tab per channel it has messages on (Email, WhatsApp, Calls), and the reply on the shown tab's channel. It opens on the item's latest channel; another tab is in the query as `tab`. On a phone it is its own screen: back and the record in the app header, Snooze, Done and the next step in a bar at its foot. -->
<template>
  <div class="relative flex min-h-0 min-w-0 flex-1 flex-col">
    <LayoutHeader v-if="isPhone">
      <template #left-header>
        <Button
          variant="ghost"
          icon="lucide-chevron-left"
          :label="__('Back to Inbox')"
          @click="emit('back')"
        />
        <h2 class="min-w-0 truncate text-lg-medium text-ink-gray-9">
          {{ item.title || item.reference_name }}
        </h2>
      </template>
      <template #right-header>
        <DropdownSheet
          :options="phoneMenu"
          :title="item.title || item.reference_name"
        >
          <Button
            variant="ghost"
            icon="lucide-ellipsis"
            :label="__('More Options')"
          />
        </DropdownSheet>
      </template>
    </LayoutHeader>
    <!-- the app header's height, beside it over the list, so their lines meet -->
    <div
      v-else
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
        <!-- a teammate's item is theirs: who holds it, in Done and Snooze's place;
             a user who may assign the record hands it to someone else from there -->
        <InboxReassign
          v-if="isTeammates && canAssign"
          :holder="item.user"
          :acting="acting"
          @reassign="reassignTo"
        />
        <div
          v-else-if="isTeammates"
          class="flex min-w-0 items-center gap-2 text-base text-ink-gray-8"
        >
          <UserAvatar :user="item.user" size="sm" class="shrink-0" hideStatus />
          <span class="truncate"><PersonHoverCard :user="item.user" /></span>
        </div>
        <ShortcutTooltip
          :label="isInboxDetailsOpen ? __('Hide details') : __('Show details')"
          :combo="getShortcutCombo(SHORTCUTS.inboxDetails)"
        >
          <Button
            variant="ghost"
            icon="lucide-panel-right"
            :label="
              isInboxDetailsOpen ? __('Hide details') : __('Show details')
            "
            :aria-pressed="isInboxDetailsOpen"
            @click="toggleInboxDetails"
          />
        </ShortcutTooltip>
        <Button
          variant="ghost"
          icon="lucide-external-link"
          :tooltip="__('Open {0}', [recordLabel])"
          :route="itemRoute(item)"
        />
        <InboxSnooze
          v-if="canSnooze"
          ref="snoozeMenu"
          :label="item.status === 'Snoozed' ? getSnoozeLabel(item) : ''"
          :snoozed="item.status === 'Snoozed'"
          @snooze="snooze(item, $event)"
          @unsnooze="unsnooze(item)"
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
      <TabList
        class="min-h-[45px] shrink-0 gap-7.5"
        :class="isPhone ? 'px-4' : 'px-5'"
      >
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

    <InboxPaneSkeleton v-if="isLoading" />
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
        :linkedEmail="route.query.email"
        :record="record"
        :user="userEmail"
        :bottomInset="composerInset"
        :older="olderEmails"
        @changed="timeline.reload()"
      />
      <!-- the record page's WhatsApp tab, on @whatsapp/ui, fed the pane's messages -->
      <div
        v-else-if="tab === 'whatsapp'"
        key="whatsapp"
        class="flex min-h-0 flex-1 flex-col pt-4"
        :class="isPhone ? 'px-3' : 'px-5'"
      >
        <WhatsAppTab
          :doctype="record.doctype"
          :docname="record.name"
          :doc="doc"
          :recordMessages="recordMessages"
        />
      </div>
      <InboxCalls
        v-else
        key="calls"
        :calls="channelRows.calls"
        :notes="channelRows.notes"
        :record="record"
        @changed="timeline.reload()"
      />
    </KeepAlive>

    <template v-if="isPhone">
      <!-- the ⋯ menu's Details: the details panel's sections in a sheet -->
      <BottomSheet
        v-model:open="showDetails"
        :title="isDeal ? __('Deal details') : __('Lead details')"
      >
        <div class="pb-6">
          <InboxDetails :record="record" />
        </div>
      </BottomSheet>
      <!-- empty: tells the email writer the record is open; it opens as a sheet -->
      <RecordEmailDock
        class="hidden"
        :doctype="record.doctype"
        :name="record.name"
      />
      <div
        v-if="hasPhoneBar"
        ref="phoneBar"
        class="mt-auto flex shrink-0 items-center gap-2 border-t border-outline-gray-2 bg-surface-base px-3 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))]"
        role="toolbar"
        :aria-label="__('Actions')"
      >
        <!-- a teammate's item is theirs: who holds it, in Done and Snooze's place -->
        <UserPickerSheet
          v-if="isTeammates && canAssign"
          :title="__('Reassign')"
          :picked="[item.user]"
          offerMe
          @pick="reassignTo"
        >
          <Button
            variant="ghost"
            class="min-w-0"
            :loading="acting"
            :aria-label="
              __('Reassign from {0}', [users.getUserLabel(item.user)])
            "
          >
            <template #prefix>
              <UserAvatar
                :user="item.user"
                size="sm"
                class="shrink-0"
                hideStatus
              />
            </template>
            <span class="truncate">{{ users.getUserLabel(item.user) }}</span>
            <template #suffix>
              <span
                class="lucide-chevron-down size-4 shrink-0 text-ink-gray-5"
                aria-hidden="true"
              />
            </template>
          </Button>
        </UserPickerSheet>
        <div
          v-else-if="isTeammates"
          class="flex min-w-0 items-center gap-2 text-base text-ink-gray-8"
        >
          <UserAvatar :user="item.user" size="sm" class="shrink-0" hideStatus />
          <span class="truncate"><PersonHoverCard :user="item.user" /></span>
        </div>
        <InboxSnooze
          v-if="canSnooze"
          ref="snoozeMenu"
          :label="item.status === 'Snoozed' ? getSnoozeLabel(item) : ''"
          :snoozed="item.status === 'Snoozed'"
          @snooze="snooze(item, $event)"
          @unsnooze="unsnooze(item)"
        />
        <Button
          v-if="canDone"
          variant="subtle"
          iconLeft="lucide-check"
          :label="__('Done')"
          :loading="acting"
          @click="markDone(item)"
        />
        <Button
          v-if="phoneStep"
          class="ml-auto"
          variant="solid"
          :iconLeft="phoneStep.icon"
          :label="phoneStep.label"
          :loading="isUnassigned && acting"
          @click="phoneStep.onClick"
        />
      </div>
    </template>
    <RecordComposer
      v-else-if="document.doc"
      ref="composer"
      v-model:doc="document.doc"
      v-model:inset="composerInset"
      :doctype="record.doctype"
      :title="replyTo"
      :canEmail="true"
      :canComment="false"
      :emailShortcut="SHORTCUTS.inboxReply"
      fullWidth
      :shown="isComposerShown"
      @sent="timeline.reload()"
    />
  </div>
</template>

<script setup>
import WhatsAppTab from '@/components/Activities/WhatsAppTab.vue'
import DropdownSheet from '@/components/DropdownSheet.vue'
import RecordComposer from '@/components/GenericRecord/RecordComposer.vue'
import UserPickerSheet from '@/components/GenericRecord/people/UserPickerSheet.vue'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import InboxCalls from '@/components/Inbox/InboxCalls.vue'
import InboxDetails from '@/components/Inbox/InboxDetails.vue'
import InboxEmailThread from '@/components/Inbox/InboxEmailThread.vue'
import InboxPaneSkeleton from '@/components/Inbox/InboxPaneSkeleton.vue'
import InboxReassign from '@/components/Inbox/InboxReassign.vue'
import InboxSnooze from '@/components/Inbox/InboxSnooze.vue'
import PersonHoverCard from '@/components/Inbox/PersonHoverCard.vue'
import LayoutHeader from '@/components/LayoutHeader.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import { callEnabled } from '@/composables/telephony'
import { useInboxActions } from '@/composables/inboxActions'
import {
  isInboxDetailsOpen,
  toggleInboxDetails,
} from '@/composables/inboxDetails'
import { provideRecordPeople } from '@/composables/inboxPeople'
import { useCallPillBand } from '@/composables/callPill'
import { isPhone } from '@/composables/phone'
import { useToastsAbovePhoneBar } from '@/composables/phoneShell'
import { onRecordEmailSent, openRecordEmail } from '@/composables/recordEmail'
import { useRecordMessages } from '@/composables/recordMessages'
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { focusWhatsAppMessage, whatsappEnabled } from '@/composables/whatsapp'
import { useDocument } from '@/data/document'
import { useRecordActivities } from '@/data/recordActivities'
import { globalStore } from '@/stores/global'
import { sessionStore } from '@/stores/session'
import { statusesStore } from '@/stores/statuses'
import { usersStore } from '@/stores/users'
import {
  channelIcon,
  getDefaultPaneTab,
  getAddressNames,
  getPaneTabs,
  getSenderName,
  getShownTab,
  getSnoozeLabel,
  isReplyAll,
  itemRoute,
} from '@/utils/inbox'
import { SHORTCUTS, getShortcutCombo } from '@/utils/shortcuts'
import { copyToClipboard } from '@/utils'
import {
  RecordEmailDock,
  openEmail,
  replyDraft,
} from '@framework/ui/components/Composer'
import { useMessages } from '@whatsapp/ui'
import {
  Badge,
  BottomSheet,
  Button,
  TabList,
  TabTrigger,
  Tabs,
} from 'frappe-ui'
import { computed, ref, useTemplateRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const props = defineProps({
  /** The open `get_items` row. */
  item: { type: Object, required: true },
})

/** `removed`: the item left the list, done or snoozed; `reassigned`: another user holds it now; `back`: a phone's back arrow. */
const emit = defineEmits(['removed', 'reassigned', 'back'])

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
const isTeammates = computed(() => !isOwn.value && !isUnassigned.value)
const isDone = computed(() => props.item.status === 'Done')
// a teammate's item is theirs to close; a done one has nothing to close or snooze
const canDone = computed(
  () => (isOwn.value || isUnassigned.value) && !isDone.value,
)
const canSnooze = computed(() => isOwn.value && !isDone.value)

const { document, assignees, permissions } = useDocument(
  record.doctype,
  record.name,
)
// assigning a record needs write permission on it, as on its page
const canAssign = computed(() => Boolean(permissions.data?.permissions?.write))
const doc = computed(() => document.doc || {})
// the statuses store keeps each colour as its text class
const statusDot = computed(() => {
  const status = doc.value.status
  if (!status) return null
  const found = isDeal ? getDealStatus(status) : getLeadStatus(status)
  return found?.color ? { class: found.color } : null
})

const { timeline, olderEmails } = useRecordActivities(
  record.doctype,
  record.name,
  $socket,
)
// on a phone, a minimized call's bar and the toasts sit above the action bar
const phoneBar = useTemplateRef('phoneBar')
useCallPillBand(phoneBar, () => isPhone.value && hasPhoneBar.value)
useToastsAbovePhoneBar(phoneBar)
provideRecordPeople(record, doc)

const recordMessages = useRecordMessages(
  useMessages,
  record.doctype,
  record.name,
  doc,
)
const { messages, recipient: whatsappRecipient } = recordMessages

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
const defaultTab = computed(() => getDefaultPaneTab(props.item, route.query))
const tab = computed({
  get: () =>
    getShownTab({
      query: route.query.tab,
      fallback: defaultTab.value,
      tabs: tabs.value,
      loaded: isLoaded.value,
    }),
  set: (value) =>
    router.replace({
      query: {
        ...route.query,
        tab: value === defaultTab.value ? undefined : value,
      },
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
    Boolean(whatsappRecipient.value) &&
    messages.messages.length > 0 &&
    !messages.needsAccount,
)
const composerInset = ref(0)

// Done, Snooze, Move back to Inbox and Assign to me take the item out of this list
const { acting, markDone, snooze, unsnooze, assignToMe, reassign } =
  useInboxActions(() => emit('removed', props.item.name))

// the assignees are read afresh: whether the holder is one decides what to unassign
async function reassignTo(to) {
  if (to === props.item.user) return
  const getAssignees = async () => {
    await assignees.reload()
    return (assignees.data || []).map((assignee) => assignee.name)
  }
  if (await reassign(props.item, to, getAssignees)) {
    assignees.reload().catch(() => {})
    emit('reassigned', props.item.name)
  }
}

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

// the pill writes to the record's address: name its owner from their latest email, else the record
const replyTo = computed(() => {
  const address = (document.doc?.email || '').toLowerCase()
  const received = channelRows.value.email
    .filter(
      (row) =>
        address &&
        getAddressNames(row.data?.sender)[0]?.address.toLowerCase() === address,
    )
    .sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''))
    .at(-1)
  if (received) return getSenderName(received, userEmail.value)
  return props.item.title || props.item.reference_name
})

// R answers on the shown tab: WhatsApp's input, else the latest email's Reply or Reply all, as its card offers
const composer = useTemplateRef('composer')
const canReply = computed(
  () =>
    Boolean(document.doc) &&
    (tab.value === 'email' || !tabs.value.length || replyByWhatsApp.value),
)
const latestEmail = computed(() =>
  channelRows.value.email
    .filter(
      (row) =>
        row.data && !row.pending && row.data.deliveryStatus !== 'Scheduled',
    )
    .sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''))
    .at(-1),
)
const isReplyingAll = computed(
  () =>
    Boolean(latestEmail.value) &&
    isReplyAll(latestEmail.value.data, userEmail.value),
)
function reply() {
  // the WhatsApp tab focuses its input, as Activity's WhatsApp message does
  if (replyByWhatsApp.value) {
    focusWhatsAppMessage.value = true
    return
  }
  const email = latestEmail.value
  // a phone has no composer band: a new email opens the writer's sheet
  if (!email)
    return isPhone.value
      ? openRecordEmail(record.doctype, document.doc)
      : composer.value?.open('email')
  openEmail(
    record.doctype,
    record.name,
    replyDraft(email, userEmail.value, isReplyingAll.value),
  )
}

// a phone has no reply band: its bar's solid button is the next step, else
// a reply on the Email tab (WhatsApp's own input sits on its tab)
const phoneStep = computed(() => {
  if (nextStep.value) return nextStep.value
  if (isLoading.value || !canReply.value || replyByWhatsApp.value) return null
  return isReplyingAll.value
    ? { label: __('Reply all'), icon: 'lucide-reply-all', onClick: reply }
    : { label: __('Reply'), icon: 'lucide-reply', onClick: reply }
})
// an own done item may have nothing to act on: no empty bar then
const hasPhoneBar = computed(
  () =>
    isTeammates.value || canSnooze.value || canDone.value || !!phoneStep.value,
)
// desktop's composer reloads it on its own `sent`
onRecordEmailSent(
  record.doctype,
  record.name,
  () => isPhone.value && timeline.reload(),
)

// the phone header's ⋯: the record's details, the record and the item's link
const showDetails = ref(false)
const phoneMenu = computed(() => [
  {
    label: __('Details'),
    icon: 'lucide-panel-right',
    onClick: () => (showDetails.value = true),
  },
  {
    label: __('Open {0}', [recordLabel]),
    icon: 'lucide-external-link',
    onClick: () => router.push(itemRoute(props.item)),
  },
  {
    label: __('Copy link'),
    icon: 'lucide-link',
    onClick: () => copyToClipboard(window.location.href),
  },
])

const snoozeMenu = useTemplateRef('snoozeMenu')
useShortcut({
  shortcut: SHORTCUTS.inboxDone,
  enabled: () => canDone.value && !acting.value,
  action: () => markDone(props.item),
})
useShortcut({
  shortcut: SHORTCUTS.inboxSnooze,
  enabled: () => canSnooze.value && !acting.value,
  action: () => snoozeMenu.value?.open(),
})
useShortcut({
  shortcut: SHORTCUTS.inboxDetails,
  enabled: () => !isPhone.value,
  action: toggleInboxDetails,
})
useShortcut({
  shortcut: SHORTCUTS.inboxReply,
  enabled: () => canReply.value,
  action: reply,
})
</script>
