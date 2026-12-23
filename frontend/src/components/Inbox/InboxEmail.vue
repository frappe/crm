<!-- One email of the Inbox thread, on the pane's own surface. Folded: a row with the avatar, sender, first words and date; Reply and ⋯ take the date's place on hover; a click opens it, and a click on the open email's head folds it back. Open: one line with the sender, "to me, Mark" (the full addresses in a popover), the date, Reply (all) and ⋯, then the body and its attachments. Right-click opens the ⋯ menu. On a phone a row and an open head are two lines, a long-press on them opens the menu, and the address details open in a sheet. -->
<template>
  <ActionContextMenu
    v-model:open="menuOpen"
    :groups="menu"
    :title="__('Email')"
  >
    <div
      class="group/card min-w-0 rounded-[10px]"
      :class="[
        isPhone ? 'w-full' : '-mx-2 w-[calc(100%+1rem)] px-2',
        folded
          ? 'cursor-pointer hover:bg-surface-gray-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-outline-gray-3'
          : isPhone
            ? 'pb-5 pt-2.5'
            : 'pb-5 pt-1.5',
        folded && (isPhone ? 'py-2.5' : 'flex h-10 items-center'),
      ]"
      :data-email="email.key"
      :role="folded ? 'button' : null"
      :tabindex="folded ? 0 : null"
      @click="folded && emit('open')"
      @keydown.enter.self="folded && emit('open')"
    >
      <div v-if="folded && isPhone" ref="head" class="flex gap-3">
        <Avatar size="md" :label="avatarLabel" :image="email.author?.image" />
        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <div class="flex h-5 items-center gap-2">
            <span class="min-w-0 flex-1 truncate text-base text-ink-gray-9">
              {{ senderName }}
            </span>
            <span class="shrink-0 text-xs text-ink-gray-5">{{ time }}</span>
          </div>
          <span class="truncate text-base text-ink-gray-6">{{ snippet }}</span>
        </div>
      </div>
      <div v-else-if="folded" class="flex h-6 w-full items-center gap-3">
        <Avatar size="md" :label="avatarLabel" :image="email.author?.image" />
        <span class="w-32 shrink-0 truncate text-base text-ink-gray-9">
          {{ senderName }}
        </span>
        <span class="min-w-0 flex-1 truncate text-base text-ink-gray-6">
          {{ snippet }}
        </span>
        <!-- the actions take the date's place on hover and focus -->
        <div
          class="relative flex h-6 min-w-15 shrink-0 items-center justify-end"
        >
          <Tooltip :text="fullTime">
            <span
              class="text-xs text-ink-gray-5 group-focus-within/card:invisible group-hover/card:invisible group-has-[[data-state=open]]/card:invisible"
            >
              {{ time }}
            </span>
          </Tooltip>
          <div
            class="absolute right-0 top-1/2 hidden -translate-y-1/2 items-center gap-1 group-focus-within/card:flex group-hover/card:flex group-has-[[data-state=open]]/card:flex"
            @click.stop
          >
            <Button
              v-if="record && actions.replyable"
              variant="ghost"
              :icon="replyAction.icon"
              :label="replyAction.label"
              :tooltip="replyAction.label"
              @click="replyAction.onClick"
            />
            <DropdownSheet
              :options="menuOptions(menu)"
              :title="__('Email')"
              align="end"
            >
              <Button
                variant="ghost"
                icon="lucide-ellipsis"
                :label="__('Email actions')"
                :tooltip="__('More')"
                :loading="actions.busy || actions.forwarding"
              />
            </DropdownSheet>
          </div>
        </div>
      </div>

      <template v-else>
        <!-- a click or Enter on the header folds the email back -->
        <div
          ref="head"
          class="flex cursor-pointer items-center gap-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-outline-gray-3"
          :class="{ 'h-7': !isPhone }"
          role="button"
          tabindex="0"
          :aria-label="__('Fold the email')"
          @click="onHeaderClick"
          @keydown.enter.self.stop="emit('fold')"
          @keydown.space.self.prevent.stop="emit('fold')"
        >
          <Avatar
            :size="isPhone ? 'xl' : 'md'"
            :label="avatarLabel"
            :image="email.author?.image"
          />
          <!-- one line; on a phone the recipients go under the name and the time -->
          <div
            class="flex min-w-0 flex-1"
            :class="isPhone ? 'flex-col gap-0.5' : 'items-center gap-3'"
          >
            <div
              class="flex h-5 items-center gap-2"
              :class="isPhone ? 'min-w-0' : 'max-w-[40%] shrink-0'"
            >
              <span class="min-w-0 truncate text-base-medium text-ink-gray-9">
                <PersonHoverCard :user="senderUser" :person="senderPerson">
                  {{ senderName }}
                </PersonHoverCard>
              </span>
              <template v-if="isPhone">
                <Badge v-if="status" v-bind="status" class="shrink-0" />
                <span class="ml-auto shrink-0 text-xs text-ink-gray-5">
                  {{ time }}
                </span>
              </template>
            </div>
            <div
              class="flex h-5 min-w-0 items-center gap-0.5 text-ink-gray-5"
              :class="isPhone ? 'text-sm' : 'text-base'"
            >
              <span v-if="recipientSummary" class="truncate">
                {{ recipientSummary }}
              </span>
              <Button
                v-if="isPhone"
                variant="ghost"
                size="xs"
                icon="lucide-chevron-down"
                :label="__('Email details')"
                @click="showDetails = true"
              />
              <Popover v-else>
                <template #trigger>
                  <Button
                    variant="ghost"
                    size="xs"
                    icon="lucide-chevron-down"
                    :label="__('Email details')"
                    :tooltip="__('Details')"
                  />
                </template>
                <template #default>
                  <div
                    class="grid max-w-96 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 px-4 py-3 text-p-sm"
                  >
                    <template v-for="line in details" :key="line.label">
                      <span class="whitespace-nowrap text-ink-gray-5">
                        {{ line.label }}
                      </span>
                      <span class="break-words text-ink-gray-8">
                        {{ line.value }}
                      </span>
                    </template>
                  </div>
                </template>
              </Popover>
              <BottomSheet
                v-if="isPhone"
                v-model:open="showDetails"
                :title="__('Email details')"
              >
                <div
                  class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2.5 px-4 pb-8 text-p-base"
                  @click.stop
                >
                  <template v-for="line in details" :key="line.label">
                    <span class="whitespace-nowrap text-ink-gray-5">
                      {{ line.label }}
                    </span>
                    <span class="break-words text-ink-gray-8">
                      {{ line.value }}
                    </span>
                  </template>
                </div>
              </BottomSheet>
            </div>
            <template v-if="!isPhone">
              <Badge v-if="status" v-bind="status" class="shrink-0" />
              <Tooltip :text="fullTime">
                <span class="ml-auto shrink-0 text-xs text-ink-gray-5">
                  {{ shortTime }}
                </span>
              </Tooltip>
            </template>
          </div>
          <div class="flex shrink-0 items-center gap-1">
            <Button
              v-if="record && actions.replyable"
              variant="ghost"
              :icon="replyAction.icon"
              :label="replyAction.label"
              :tooltip="replyAction.label"
              @click="replyAction.onClick"
            />
            <DropdownSheet
              :options="menuOptions(menu)"
              :title="__('Email')"
              align="end"
            >
              <Button
                variant="ghost"
                icon="lucide-ellipsis"
                :label="__('Email actions')"
                :tooltip="__('More')"
                :loading="actions.busy || actions.forwarding"
              />
            </DropdownSheet>
          </div>
        </div>
        <!-- the body brings 12px of its own -->
        <div
          class="pt-1 text-p-base text-ink-gray-8"
          :class="{ 'opacity-60': email.pending }"
        >
          <EmailContent :content="data.content || ''" />
        </div>
        <div
          v-if="data.attachments?.length"
          class="mt-6 grid grid-cols-[repeat(auto-fill,minmax(0,18rem))] gap-2"
        >
          <InboxAttachment
            v-for="file in data.attachments"
            :key="file.file_url"
            :file="file"
          />
        </div>
      </template>
    </div>
  </ActionContextMenu>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { menuOptions } from '@/components/ContextMenu/actionMenu'
import DropdownSheet from '@/components/DropdownSheet.vue'
import { useEmailActions } from '@/components/GenericRecord/timeline/emailActions'
import { useEmailFollowUps } from '@/components/GenericRecord/timeline/emailFollowUps'
import InboxAttachment from '@/components/Inbox/InboxAttachment.vue'
import PersonHoverCard from '@/components/Inbox/PersonHoverCard.vue'
import { isPhone, useBackClose } from '@/composables/phone'
import { useLongPress } from '@/composables/useLongPress'
import { usersStore } from '@/stores/users'
import { copyToClipboard, htmlToText } from '@/utils'
import { recordRoute } from '@/utils/home'
import {
  emailSnippet,
  fullDateTime,
  getAddressNames,
  getRecipientSummary,
  getSenderName,
  inboxTime,
  isReplyAll,
  shortDateTime,
} from '@/utils/inbox'
import EmailContent from '@framework/ui/components/ActivityTimeline/EmailContent.vue'
import { Avatar, Badge, BottomSheet, Button, Popover, Tooltip } from 'frappe-ui'
import { computed, ref, useTemplateRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const props = defineProps({
  /** The email's timeline row. */
  email: { type: Object, required: true },
  /** The record the email belongs to, `{ doctype, name }`; none for an Unmatched sender's, which has no reply or follow-up. */
  record: { type: Object, default: null },
  /** The session user's email address. */
  user: { type: String, required: true },
  folded: { type: Boolean, default: false },
})

/** `open`: the folded card was clicked; `fold`: the open card's header was; `changed`: an action changed the record's feed. */
const emit = defineEmits(['open', 'fold', 'changed'])

// not a click on the header's buttons, links or names, nor the end of a text
// selection; the folded card drawn before the click reaches the card would open it again
function onHeaderClick(event) {
  if (event.target.closest('button, a, [data-person]')) return
  if (window.getSelection()?.toString()) return
  event.stopPropagation()
  emit('fold')
}

// a phone opens the menu with a long-press on the card's head (the body keeps text selection)
const menuOpen = ref(false)
useLongPress(useTemplateRef('head'), () => {
  if (isPhone.value) menuOpen.value = true
})
const showDetails = ref(false)
useBackClose(
  () => showDetails.value,
  () => (showDetails.value = false),
)

const route = useRoute()
const router = useRouter()
const users = usersStore()
const data = computed(() => props.email.data)
const isScheduled = computed(() => data.value.deliveryStatus === 'Scheduled')
const followUps = useEmailFollowUps(
  computed(() => props.record),
  data,
  () => emit('changed'),
)

// Copy link opens this email in the Inbox item; the record link is for anyone, on the record's Emails tab
const copyGroup = computed(() => ({
  items: [
    {
      label: __('Copy text'),
      icon: 'lucide-copy',
      onClick: () => copyToClipboard(htmlToText(data.value.content || '')),
    },
    !props.email.pending && {
      label: __('Copy link'),
      icon: 'lucide-link',
      onClick: () => copyToClipboard(inboxLink()),
    },
    props.record && {
      label: __('Copy record link'),
      icon: 'lucide-link-2',
      onClick: () => copyToClipboard(recordLink()),
    },
  ].filter(Boolean),
}))

// the ⋯ and right-click menu: the replies (or a scheduled email's actions), Follow up in, Copy
const ownMenu = computed(() => [
  ...(props.email.pending || isScheduled.value
    ? []
    : [
        {
          items: [
            {
              label: __('Follow up in'),
              icon: 'lucide-calendar-clock',
              items: followUps.value.flatMap((group) => group.items),
            },
          ],
        },
      ]),
  copyGroup.value,
])
const actions = useEmailActions(
  () => ({
    email: props.email,
    doctype: props.record?.doctype,
    name: props.record?.name,
    user: props.user,
    menu: ownMenu.value,
  }),
  () => emit('changed'),
)
// with no record, only the copies
const menu = computed(() =>
  props.record ? actions.contextGroups : [copyGroup.value],
)

// the open item's address with ?email=: an Inbox item is the user's own
function inboxLink() {
  const href = router.resolve({
    path: route.path,
    query: { email: data.value.name },
  }).href
  return new URL(href, window.location.origin).href
}

function recordLink() {
  const href = router.resolve({
    ...recordRoute(props.record),
    hash: '#emails',
  }).href
  return new URL(href, window.location.origin).href
}

const sender = computed(() => getAddressNames(data.value.sender, props.user)[0])
const senderAddress = computed(() => sender.value?.address || '')
const senderName = computed(() => getSenderName(props.email, props.user))
// a CRM user's card for one of ours, else the customer's
const senderUser = computed(() => {
  const address = senderAddress.value.toLowerCase()
  if (!address) return ''
  return (
    users.crmUsers?.find((user) => user.email?.toLowerCase() === address)
      ?.name || ''
  )
})
// "me" names my emails, but my avatar takes my own name's initial
const avatarLabel = computed(
  () =>
    props.email.author?.fullname ||
    (senderUser.value && users.getUserLabel(senderUser.value)) ||
    senderName.value,
)
const senderPerson = computed(() => ({
  label: senderName.value,
  email: senderAddress.value,
}))
const recipientSummary = computed(() =>
  getRecipientSummary(data.value, props.user),
)

const replyAction = computed(() => {
  const replyAll = isReplyAll(data.value, props.user)
  return {
    label: replyAll ? __('Reply all') : __('Reply'),
    icon: replyAll ? 'lucide-reply-all' : 'lucide-reply',
    onClick: () => actions.reply(replyAll),
  }
})

const snippet = computed(() => emailSnippet(data.value.content))
const time = computed(() => inboxTime(props.email.timestamp))
const fullTime = computed(() => fullDateTime(props.email.timestamp))
const shortTime = computed(() => shortDateTime(props.email.timestamp))
const details = computed(() =>
  [
    [__('From'), data.value.sender],
    [__('To'), data.value.to],
    [__('Cc'), data.value.cc],
    [__('Bcc'), data.value.bcc],
    [__('Subject'), data.value.subject],
    [__('Date'), fullTime.value],
  ]
    .filter(([, value]) => value)
    .map(([label, value]) => ({ label, value })),
)

// routine delivery states stay quiet; one that needs a look shows
const QUIET_STATES = ['', 'Sent', 'Received', 'Opened', 'Read', 'Clicked']
const status = computed(() => {
  const state = data.value.deliveryStatus || ''
  if (QUIET_STATES.includes(state)) return null
  return {
    variant: 'subtle',
    label: __(state),
    theme: ['Scheduled', 'Sending'].includes(state) ? 'amber' : 'red',
  }
})
</script>
