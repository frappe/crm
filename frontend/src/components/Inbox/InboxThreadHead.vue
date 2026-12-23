<!-- The head of one subject's emails in the Inbox pane: a line with the subject and "Needs reply" when the other side wrote last, which stay where they are as a click opens or closes the thread. Closed, the line ends with how many emails and when the last one came. Open, it ends with Expand all and ⋯ on hover, and under it, for two emails or more, is who is on it, how many since when, and the files. Right-click opens the ⋯ menu; a phone long-presses. -->
<template>
  <ActionContextMenu
    v-model:open="menuOpen"
    :groups="menu"
    :title="__('Thread')"
  >
    <div
      ref="head"
      class="group/thread w-full min-w-0 cursor-pointer"
      @click="onHeadClick"
    >
      <!-- a long subject takes a second line once open -->
      <SmoothHeight :follow="open">
        <div
          class="flex min-h-10 items-start gap-2 rounded-[10px] has-[h3_:focus-visible]:[outline:var(--focus-outline-default)]"
          :class="[
            isPhone ? 'w-full' : '-mx-2 w-[calc(100%+1rem)] px-2',
            !open && 'hover:bg-surface-gray-1',
          ]"
        >
          <Tooltip :text="isCut ? title : ''">
            <h3 class="min-w-0 py-[9px] text-lg-medium text-ink-gray-9">
              <span
                class="focus:outline-none"
                :class="open ? 'line-clamp-2' : 'line-clamp-1'"
                role="button"
                tabindex="0"
                :aria-expanded="open"
                @mouseenter="measureTitle"
                @keydown.enter="emit('toggle')"
                @keydown.space.prevent="emit('toggle')"
              >
                {{ title }}
              </span>
            </h3>
          </Tooltip>
          <span v-if="isWaiting" class="flex h-10 shrink-0 items-center">
            <Badge v-bind="NEEDS_REPLY" />
          </span>
          <!-- both ends keep their place, seen or not: the subject has the same room in both states -->
          <div
            class="ml-auto grid h-10 shrink-0 items-center justify-items-end"
          >
            <span
              class="text-xs text-ink-gray-5 [grid-area:1/1]"
              :class="{ invisible: open }"
            >
              {{ closedMeta }}
            </span>
            <div
              v-if="!isPhone"
              class="invisible flex items-center gap-1 [grid-area:1/1]"
              :class="
                open &&
                'group-focus-within/thread:visible group-hover/thread:visible group-has-[[data-state=open]]/thread:visible'
              "
              @click.stop
            >
              <Button
                v-if="hasFacts"
                variant="ghost"
                :icon="allOpen ? collapseAll.icon : expandAll.icon"
                :label="allOpen ? collapseAll.label : expandAll.label"
                :tooltip="allOpen ? collapseAll.label : expandAll.label"
                @click="(allOpen ? collapseAll : expandAll).onClick()"
              />
              <DropdownSheet
                :options="menuOptions(menu)"
                :title="__('Thread')"
                align="end"
              >
                <Button
                  variant="ghost"
                  icon="lucide-ellipsis"
                  :label="__('Thread actions')"
                  :tooltip="__('More')"
                />
              </DropdownSheet>
            </div>
          </div>
        </div>
      </SmoothHeight>
      <SmoothHeight v-if="hasFacts" :open="open">
        <div
          class="flex h-5 min-w-0 items-center gap-2 text-base text-ink-gray-6"
        >
          <Tooltip :text="names">
            <div
              class="flex shrink-0 items-center"
              role="img"
              :aria-label="names"
            >
              <Avatar
                v-for="person in people.slice(0, MAX_AVATARS)"
                :key="person.address"
                size="sm"
                class="-ml-1 ring-2 ring-[color:var(--surface-base)] first:ml-0"
                :label="person.label"
                :image="person.image"
              />
            </div>
          </Tooltip>
          <span class="min-w-0 truncate">
            {{ getThreadSpan(emails, { hasOlder }) }}
          </span>
          <template v-if="files">
            <span class="text-ink-gray-5" aria-hidden="true">·</span>
            <span class="inline-flex shrink-0 items-center gap-1">
              <span class="lucide-paperclip size-3.5" aria-hidden="true" />
              {{ files === 1 ? __('1 file') : __('{0} files', [files]) }}
            </span>
          </template>
        </div>
      </SmoothHeight>
    </div>
  </ActionContextMenu>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { menuOptions } from '@/components/ContextMenu/actionMenu'
import DropdownSheet from '@/components/DropdownSheet.vue'
import SmoothHeight from '@/components/SmoothHeight.vue'
import { isPhone } from '@/composables/phone'
import { useLongPress } from '@/composables/useLongPress'
import { usersStore } from '@/stores/users'
import { copyToClipboard } from '@/utils'
import { inboxTime } from '@/utils/inbox'
import {
  countFiles,
  getEmailCount,
  getThreadPeople,
  getThreadSpan,
  needsReply,
} from '@/utils/inboxThread'
import { Avatar, Badge, Button, Tooltip } from 'frappe-ui'
import { computed, ref, useTemplateRef } from 'vue'

const props = defineProps({
  /** The thread's subject without its Re: and Fwd:. */
  subject: { type: String, default: '' },
  /** Its loaded emails, oldest first. */
  emails: { type: Array, required: true },
  /** A reply can be sent from here: says "Needs reply". */
  canReply: { type: Boolean, default: false },
  /** The server holds older emails of the record, maybe of this thread. */
  hasOlder: { type: Boolean, default: false },
  /** The session user's email address. */
  user: { type: String, required: true },
  open: { type: Boolean, default: false },
  /** Every email of the thread shows in full. */
  allOpen: { type: Boolean, default: false },
  /** The thread shows as it first opens: earlier emails in one line, the latest in full. */
  collapsed: { type: Boolean, default: false },
})

/** `toggle`: open the closed thread or close the open one; `expandAll`, `collapseAll`: its emails. */
const emit = defineEmits(['toggle', 'expandAll', 'collapseAll'])

const MAX_AVATARS = 3
const NEEDS_REPLY = {
  variant: 'subtle',
  theme: 'amber',
  label: __('Needs reply'),
}

const title = computed(() => props.subject || __('(No subject)'))
const hasFacts = computed(() => props.emails.length > 1)
const isWaiting = computed(() => props.canReply && needsReply(props.emails))
const files = computed(() => countFiles(props.emails))

const users = usersStore()
// "me" in the names, my own name's initial on the avatar
const people = computed(() =>
  getThreadPeople(props.emails, props.user).map((person) =>
    person.address.toLowerCase() === props.user.toLowerCase()
      ? { ...person, label: users.getUserLabel() }
      : person,
  ),
)
const names = computed(() =>
  people.value.map((person) => person.name).join(', '),
)

const closedMeta = computed(() => {
  const time = inboxTime(props.emails.at(-1)?.timestamp)
  if (isPhone.value) return time
  return [getEmailCount(props.emails, { hasOlder: props.hasOlder }), time]
    .filter(Boolean)
    .join(' · ')
})

// the tooltip only repeats a subject that does not fit
const isCut = ref(false)
function measureTitle({ currentTarget: heading }) {
  isCut.value =
    heading.scrollWidth > heading.clientWidth ||
    heading.scrollHeight > heading.clientHeight
}

// not the end of a text selection
function onHeadClick() {
  if (!window.getSelection()?.toString()) emit('toggle')
}

const expandAll = {
  label: __('Expand all'),
  icon: 'lucide-unfold-vertical',
  onClick: () => emit('expandAll'),
}
const collapseAll = {
  label: __('Collapse all'),
  icon: 'lucide-fold-vertical',
  onClick: () => emit('collapseAll'),
}
const menu = computed(() => [
  {
    items: [
      props.open && hasFacts.value && !props.allOpen && expandAll,
      props.open && hasFacts.value && !props.collapsed && collapseAll,
      {
        label: props.open ? __('Close thread') : __('Open thread'),
        icon: props.open ? 'lucide-chevron-up' : 'lucide-chevron-down',
        onClick: () => emit('toggle'),
      },
    ].filter(Boolean),
  },
  {
    items: [
      {
        label: __('Copy subject'),
        icon: 'lucide-copy',
        onClick: () => copyToClipboard(title.value),
      },
    ],
  },
])

const menuOpen = ref(false)
useLongPress(useTemplateRef('head'), () => {
  if (isPhone.value) menuOpen.value = true
})
</script>
