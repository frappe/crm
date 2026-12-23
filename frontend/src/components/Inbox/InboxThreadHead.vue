<!-- The head of one subject's emails in the Inbox pane. Closed: one line, the subject, "Needs reply" when the other side wrote last, how many emails and when the last one came; a click opens the thread. Open: the subject as a title (a click closes the thread) with Expand all and ⋯ on hover, and under it, for two emails or more, who is on it, how many since when, and the files. Right-click opens the ⋯ menu; a phone long-presses. On a phone the badge ends the second line. -->
<template>
  <ActionContextMenu
    v-model:open="menuOpen"
    :groups="menu"
    :title="__('Thread')"
  >
    <!-- a heading in both states, with its button inside -->
    <h3 v-if="!open" class="w-full min-w-0">
      <span
        ref="toggle"
        class="flex h-10 min-w-0 cursor-pointer items-center gap-2 rounded-[10px] hover:bg-surface-gray-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-outline-gray-3"
        :class="isPhone ? 'w-full' : '-mx-2 w-[calc(100%+1rem)] px-2'"
        role="button"
        tabindex="0"
        aria-expanded="false"
        @click="emit('toggle')"
        @keydown.enter.self="toggleByKey"
        @keydown.space.self.prevent="toggleByKey"
      >
        <Tooltip :text="isCut ? title : ''">
          <span
            class="min-w-0 truncate text-lg-medium text-ink-gray-9"
            @mouseenter="measureTitle"
          >
            {{ title }}
          </span>
        </Tooltip>
        <Badge v-if="isWaiting" v-bind="NEEDS_REPLY" class="shrink-0" />
        <span class="ml-auto shrink-0 text-xs text-ink-gray-5">
          {{ closedMeta }}
        </span>
      </span>
    </h3>

    <div
      v-else
      ref="head"
      class="group/thread flex w-full min-w-0 cursor-pointer flex-col"
      @click="onHeadClick"
    >
      <div class="flex min-h-7 items-start gap-2">
        <Tooltip :text="isCut ? title : ''">
          <h3
            class="line-clamp-2 min-w-0 py-[3px] text-lg-medium text-ink-gray-9"
            @mouseenter="measureTitle"
          >
            <span
              ref="toggle"
              class="focus-visible:outline focus-visible:outline-2 focus-visible:outline-outline-gray-3"
              role="button"
              tabindex="0"
              aria-expanded="true"
              @keydown.enter="toggleByKey"
              @keydown.space.prevent="toggleByKey"
            >
              {{ title }}
            </span>
          </h3>
        </Tooltip>
        <span
          v-if="isWaiting && !(isPhone && hasFacts)"
          class="flex h-7 shrink-0 items-center"
        >
          <Badge v-bind="NEEDS_REPLY" />
        </span>
        <!-- keep their place while hidden: a long subject does not wrap anew on hover -->
        <div
          v-if="!isPhone"
          class="invisible ml-auto flex h-7 shrink-0 items-center gap-1 group-focus-within/thread:visible group-hover/thread:visible group-has-[[data-state=open]]/thread:visible"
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
      <div
        v-if="hasFacts"
        class="flex h-6 min-w-0 items-center gap-2 text-base text-ink-gray-6"
        :class="isPhone ? 'mt-1.5' : 'mt-0.5'"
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
        <Badge
          v-if="isPhone && isWaiting"
          v-bind="NEEDS_REPLY"
          class="ml-auto shrink-0"
        />
      </div>
    </div>
  </ActionContextMenu>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { menuOptions } from '@/components/ContextMenu/actionMenu'
import DropdownSheet from '@/components/DropdownSheet.vue'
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
import { computed, nextTick, ref, useTemplateRef } from 'vue'

const props = defineProps({
  /** The thread's subject without its Re: and Fwd:. */
  subject: { type: String, default: '' },
  /** Its loaded emails, oldest first. */
  emails: { type: Array, required: true },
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
const isWaiting = computed(() => needsReply(props.emails))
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

// the other state draws its own control: a key keeps the focus on it
const toggle = useTemplateRef('toggle')
async function toggleByKey() {
  emit('toggle')
  await nextTick()
  toggle.value?.focus()
}

const menuOpen = ref(false)
const head = useTemplateRef('head')
useLongPress(
  () => (props.open ? head.value : toggle.value),
  () => {
    if (isPhone.value) menuOpen.value = true
  },
)
</script>
