<!-- One email of the Inbox thread, a card as Suite Mail's thread draws it. Folded: avatar, sender, first words and date on one line; Reply and ⋯ take the date's place on hover; a click opens it. Open: sender and address, "to me, Mark" with the full addresses in a popover, the date, Reply (all) and ⋯, then the body and its attachments. Right-click opens the ⋯ menu. -->
<template>
  <ActionContextMenu :groups="menu" :title="__('Email')">
    <div
      class="group/card w-full min-w-0 rounded-xl border border-outline-gray-2 px-4 py-3"
      :class="{
        'cursor-pointer hover:bg-surface-gray-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-outline-gray-3':
          folded,
      }"
      :data-email="email.key"
      :role="folded ? 'button' : null"
      :tabindex="folded ? 0 : null"
      @click="folded && emit('open')"
      @keydown.enter.self="folded && emit('open')"
    >
      <div v-if="folded" class="flex h-6 items-center gap-3">
        <Avatar size="md" :label="senderName" :image="email.author?.image" />
        <span
          class="max-w-[40%] shrink-0 truncate text-[15px] font-semibold leading-5 text-ink-gray-9"
        >
          {{ senderName }}
        </span>
        <span class="min-w-0 flex-1 truncate text-base text-ink-gray-7">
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
              v-if="actions.replyable"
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
        <div class="flex items-start gap-3 pb-5">
          <Avatar size="2xl" :label="senderName" :image="email.author?.image" />
          <div class="min-w-0 flex-1">
            <div class="flex h-6 min-w-0 items-center gap-1.5">
              <span
                class="shrink-0 truncate text-[15px] font-semibold leading-5 text-ink-gray-9"
              >
                {{ senderName }}
              </span>
              <span
                v-if="senderAddress"
                class="min-w-0 truncate text-sm text-ink-gray-5"
              >
                &lt;{{ senderAddress }}&gt;
              </span>
              <Badge
                v-if="status"
                variant="subtle"
                :theme="status.theme"
                :label="status.label"
              />
            </div>
            <div
              v-if="recipientSummary"
              class="flex h-5 min-w-0 items-center gap-1 text-sm text-ink-gray-5"
            >
              <span class="truncate">{{ recipientSummary }}</span>
              <Popover>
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
            </div>
            <div class="mt-1 text-xs text-ink-gray-5">{{ fullTime }}</div>
          </div>
          <div class="flex h-6 shrink-0 items-center gap-1">
            <Button
              v-if="actions.replyable"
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
        <div
          class="text-base leading-[22px] text-ink-gray-8"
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
import { copyToClipboard, htmlToText } from '@/utils'
import { recordRoute } from '@/utils/home'
import {
  emailSnippet,
  getAddressNames,
  getRecipientSummary,
  inboxTime,
} from '@/utils/inbox'
import EmailContent from '@framework/ui/components/ActivityTimeline/EmailContent.vue'
import { Avatar, Badge, Button, Popover, Tooltip, dayjsLocal } from 'frappe-ui'
import { computed } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  /** The email's timeline row. */
  email: { type: Object, required: true },
  /** The record the email belongs to, `{ doctype, name }`. */
  record: { type: Object, required: true },
  /** The session user's email address. */
  user: { type: String, required: true },
  folded: { type: Boolean, default: false },
})

/** `open`: the folded card was clicked; `changed`: an action changed the record's feed. */
const emit = defineEmits(['open', 'changed'])

const router = useRouter()
const data = computed(() => props.email.data)
const isScheduled = computed(() => data.value.deliveryStatus === 'Scheduled')
const followUps = useEmailFollowUps(
  computed(() => props.record),
  data,
  () => emit('changed'),
)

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
  {
    items: [
      {
        label: __('Copy text'),
        icon: 'lucide-copy',
        onClick: () => copyToClipboard(htmlToText(data.value.content || '')),
      },
      {
        label: __('Copy link'),
        icon: 'lucide-link',
        onClick: () => copyToClipboard(recordLink()),
      },
    ],
  },
])
const actions = useEmailActions(
  () => ({
    email: props.email,
    doctype: props.record.doctype,
    name: props.record.name,
    user: props.user,
    menu: ownMenu.value,
  }),
  () => emit('changed'),
)
const menu = computed(() => actions.contextGroups)

// the record's Emails tab: an Inbox item is the user's own, a record link is not
function recordLink() {
  const href = router.resolve({
    ...recordRoute(props.record),
    hash: '#emails',
  }).href
  return new URL(href, window.location.origin).href
}

const sender = computed(() => getAddressNames(data.value.sender, props.user)[0])
const senderAddress = computed(() => sender.value?.address || '')
const senderName = computed(() => {
  if (sender.value?.name === __('me')) return sender.value.name
  return props.email.author?.fullname || sender.value?.name || __('Unknown')
})
const recipientSummary = computed(() =>
  getRecipientSummary(data.value, props.user),
)

// Reply all when the email went to more than one person, else Reply
const replyAction = computed(() => {
  const recipients = [data.value.to, data.value.cc]
    .flatMap((list) => getAddressNames(list, props.user))
    .filter((recipient) => recipient.name !== __('me'))
  const replyAll = recipients.length > 1
  return {
    label: replyAll ? __('Reply all') : __('Reply'),
    icon: replyAll ? 'lucide-reply-all' : 'lucide-reply',
    onClick: () => actions.reply(replyAll),
  }
})

const snippet = computed(() => emailSnippet(data.value.content))
const time = computed(() => inboxTime(props.email.timestamp))
const fullTime = computed(() =>
  dayjsLocal(props.email.timestamp).format('ddd, MMM D, YYYY · h:mm A'),
)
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
    label: __(state),
    theme: ['Scheduled', 'Sending'].includes(state) ? 'amber' : 'red',
  }
})
</script>
