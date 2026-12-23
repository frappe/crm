<!-- The Inbox's reading pane for an Unmatched sender, someone on no lead or deal: their name and address or number, Discard, Create lead and Link to lead or deal, the leads and deals that may be them, and their messages, read only (a reply waits until they are linked). An email address has its emails; a number has a WhatsApp and a Calls tab, opening on the row's latest channel. On a phone it is its own screen: back and the sender in the app header, the possible matches at the top of the thread, the actions in a bar at its foot. -->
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
          {{ title }}
        </h2>
      </template>
      <template #right-header>
        <DropdownSheet :options="phoneMenu" :title="title">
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
      <h2 class="min-w-0 shrink truncate text-lg font-semibold text-ink-gray-9">
        {{ title }}
      </h2>
      <span
        v-if="address !== title"
        class="min-w-0 flex-1 truncate text-base text-ink-gray-5"
      >
        {{ address }}
      </span>
      <div class="ml-auto flex shrink-0 items-center gap-2">
        <ShortcutTooltip
          :label="__('Discard')"
          :combo="getShortcutCombo(SHORTCUTS.inboxDiscard)"
        >
          <Button
            variant="subtle"
            iconLeft="lucide-x"
            :label="__('Discard')"
            :loading="unmatched.acting.value"
            @click="unmatched.discard([item])"
          />
        </ShortcutTooltip>
        <Button
          variant="subtle"
          iconLeft="lucide-plus"
          :label="__('Create lead')"
          :disabled="unmatched.acting.value"
          @click="unmatched.createLead(item)"
        />
        <ShortcutTooltip
          :label="__('Link to lead or deal')"
          :combo="getShortcutCombo(SHORTCUTS.inboxLink)"
        >
          <Button
            variant="solid"
            iconLeft="lucide-link"
            :label="__('Link to lead or deal')"
            @click="unmatched.openLink([item])"
          />
        </ShortcutTooltip>
      </div>
    </div>

    <InboxPossibleMatches
      v-if="!isPhone"
      class="border-b border-outline-gray-1 px-5"
      :item="item"
    />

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
          {{ TAB_LABELS[one.value] }}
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
      :title="__('No messages left')"
      :description="
        __('Their messages were linked elsewhere, or are older than 30 days.')
      "
    />
    <KeepAlive v-else>
      <InboxEmailThread
        v-if="tab === 'email'"
        key="email"
        :emails="messages.email"
        :linkedEmail="route.query.email"
        :user="userEmail"
      >
        <template v-if="isPhone" #top>
          <InboxPossibleMatches class="px-4" :item="item" />
        </template>
      </InboxEmailThread>
      <div
        v-else-if="tab === 'whatsapp'"
        key="whatsapp"
        class="flex min-h-0 flex-1 flex-col overflow-y-auto pt-4"
        :class="isPhone ? 'px-3' : 'px-5'"
      >
        <InboxPossibleMatches v-if="isPhone" class="-mt-2 mb-2" :item="item" />
        <MessageList
          :messages="messages.whatsapp"
          :canReply="false"
          :windowOpen="false"
          :phone="isPhone"
          :copyLabel="__('Copy')"
          :copiedLabel="__('Copied')"
          :copyFailedLabel="
            __('Could not copy. Select the text and copy it instead.')
          "
          :messageActionsLabel="__('Message actions')"
          :senderName="title"
          :youLabel="__('You')"
          :reactedByLabel="__('Reacted by')"
          :todayLabel="__('Today')"
          :yesterdayLabel="__('Yesterday')"
          :failedMessageLabel="__('Failed to send message')"
          :flowSubmittedLabel="__('Form submitted')"
          :flowSensitiveLabel="
            __('Hidden: the form marks this answer as sensitive')
          "
          :flowYesLabel="__('Yes')"
          :flowNoLabel="__('No')"
          :flowOneFileLabel="__('1 file')"
          :flowFilesLabel="__('{0} files', ['{0}'])"
          rowClass="activity"
        />
      </div>
      <InboxCalls v-else key="calls" :calls="messages.calls">
        <template v-if="isPhone" #top>
          <InboxPossibleMatches class="px-4" :item="item" />
        </template>
      </InboxCalls>
    </KeepAlive>

    <div
      v-if="isPhone"
      class="mt-auto flex shrink-0 items-center gap-2 border-t border-outline-gray-2 bg-surface-base px-3 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))]"
      role="toolbar"
      :aria-label="__('Actions')"
    >
      <Button
        variant="subtle"
        iconLeft="lucide-x"
        :label="__('Discard')"
        :loading="unmatched.acting.value"
        @click="unmatched.discard([item])"
      />
      <Button
        variant="subtle"
        iconLeft="lucide-plus"
        :label="__('Create lead')"
        :disabled="unmatched.acting.value"
        @click="unmatched.createLead(item)"
      />
      <Button
        class="ml-auto"
        variant="solid"
        iconLeft="lucide-link"
        :label="__('Link')"
        @click="unmatched.openLink([item])"
      />
    </div>
  </div>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import InboxCalls from '@/components/Inbox/InboxCalls.vue'
import InboxEmailThread from '@/components/Inbox/InboxEmailThread.vue'
import InboxPaneSkeleton from '@/components/Inbox/InboxPaneSkeleton.vue'
import InboxPossibleMatches from '@/components/Inbox/InboxPossibleMatches.vue'
import LayoutHeader from '@/components/LayoutHeader.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import {
  usePossibleMatches,
  useUnmatchedActions,
} from '@/composables/inboxUnmatched'
import { isPhone } from '@/composables/phone'
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { whatsappEnabled } from '@/composables/whatsapp'
import { sessionStore } from '@/stores/session'
import { usersStore } from '@/stores/users'
import { copyToClipboard } from '@/utils'
import {
  channelIcon,
  getDefaultPaneTab,
  getPaneTabs,
  getRowTitle,
  getSenderAddress,
  getShownTab,
  isEmailSender,
} from '@/utils/inbox'
import { SHORTCUTS, getShortcutCombo } from '@/utils/shortcuts'
import { MessageList } from '@whatsapp/ui'
import { TabList, TabTrigger, Tabs, createResource } from 'frappe-ui'
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const props = defineProps({
  /** The open Unmatched `get_items` row. */
  item: { type: Object, required: true },
})

/** `back`: a phone's back arrow. */
const emit = defineEmits(['back'])

const route = useRoute()
const router = useRouter()
const { user } = sessionStore()
const users = usersStore()
const unmatched = useUnmatchedActions()
const userEmail = computed(() => users.getUser().email || '')

// the leads and deals that may be the sender: cached per row, refreshed on each opening
usePossibleMatches(props.item).fetch()

const title = computed(() => getRowTitle(props.item))
const address = computed(() => getSenderAddress(props.item))

// an address writes emails; a number sends WhatsApp messages and calls
const CHANNELS = isEmailSender(props.item)
  ? { email: 'Email' }
  : { whatsapp: 'WhatsApp', calls: 'Call' }
const TAB_ICONS = {
  email: 'lucide-mail',
  whatsapp: channelIcon('WhatsApp'),
  calls: 'lucide-phone',
}
const TAB_LABELS = {
  email: __('Email'),
  whatsapp: __('WhatsApp'),
  calls: __('Calls'),
}

// each channel's messages, cached per row, so reopening it draws at once
const resources = Object.fromEntries(
  Object.entries(CHANNELS).map(([tab, channel]) => [
    tab,
    createResource({
      url: 'crm.api.inbox.get_sender_messages',
      method: 'GET',
      params: { item: props.item.name, channel },
      cache: ['InboxSenderMessages', user, props.item.name, channel],
      auto: tab !== 'whatsapp',
    }),
  ]),
)
// WhatsApp's setting can arrive after the pane opens, as on a reload
const shown = computed(() =>
  Object.entries(resources)
    .filter(([tab]) => tab !== 'whatsapp' || whatsappEnabled.value)
    .map(([, resource]) => resource),
)
watch(whatsappEnabled, (enabled) => enabled && resources.whatsapp?.fetch(), {
  immediate: true,
})
// a new message from the sender moves the row's time (the list reloads it on
// the update); a read, or the update of a link that removed the row, does not
watch(
  () => props.item.last_message_at,
  () => shown.value.forEach((resource) => resource.reload()),
)

// newest first from the server; a WhatsApp thread reads oldest first
const messages = computed(() => ({
  email: resources.email?.data || [],
  whatsapp: whatsappEnabled.value
    ? [...(resources.whatsapp?.data || [])].reverse()
    : [],
  calls: resources.calls?.data || [],
}))
const isLoaded = computed(() =>
  shown.value.every((resource) => resource.data || resource.error),
)
const tabs = computed(() =>
  getPaneTabs({
    email: messages.value.email.length,
    whatsapp: messages.value.whatsapp.length,
    calls: messages.value.calls.length,
  }),
)

// the row's channel is the default tab and stays out of the address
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

// the phone header's ⋯: copy the address or number, or the row's link
const phoneMenu = computed(() => [
  {
    label: isEmailSender(props.item)
      ? __('Copy email address')
      : __('Copy number'),
    icon: 'lucide-copy',
    onClick: () => copyToClipboard(props.item.sender),
  },
  {
    label: __('Copy link'),
    icon: 'lucide-link',
    onClick: () => copyToClipboard(window.location.href),
  },
])

const idle = () => !unmatched.acting.value
useShortcut({
  shortcut: SHORTCUTS.inboxDiscard,
  enabled: idle,
  action: () => unmatched.discard([props.item]),
})
useShortcut({
  shortcut: SHORTCUTS.inboxLink,
  enabled: idle,
  action: () => unmatched.openLink([props.item]),
})
</script>
