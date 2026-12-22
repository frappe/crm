<!-- The WhatsApp composer's "To" line, when the record holds two or more chats: who a reply goes to, and a menu ("Send to") to pick another of the record's people. On a phone the menu is a sheet. -->
<template>
  <div class="mx-3 flex min-w-0 items-center gap-1.5 sm:mx-0">
    <span class="ps-0.5 text-base text-ink-gray-5">{{ __('To') }}</span>
    <DropdownSheet
      :options="options"
      :title="__('Send to')"
      align="start"
      @update:open="(open) => open && (now = Date.now())"
    >
      <Button
        variant="ghost"
        class="min-w-0"
        :aria-label="__('Send to {0}', [chosen.name])"
      >
        <template #prefix>
          <component :is="chosen.icon" />
        </template>
        <span class="truncate">{{ chosen.name }}</span>
        <template #suffix>
          <span
            class="lucide-chevron-down size-4 text-ink-gray-5"
            aria-hidden="true"
          />
        </template>
      </Button>
    </DropdownSheet>
  </div>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import { isPhone } from '@/composables/phone'
import {
  findChatRow,
  getChatName,
  getChatWindow,
  getWriterAvatar,
} from '@/composables/recordMessages'
import { formatPhone } from '@/utils/callLog'
import { timeAgo } from '@/utils'
import { Avatar, Tooltip } from 'frappe-ui'
import { computed, h, markRaw, ref } from 'vue'

const props = defineProps({
  /** `useRecordMessages`' `chatRows`: two or more. */
  rows: { type: Array, required: true },
  /** Where a reply goes now: one row's `to`. */
  recipient: { type: String, required: true },
  /** The record's people (`useRecordPeople`), who name the chats. */
  people: { type: Object, default: null },
  doctype: { type: String, required: true },
})
const emit = defineEmits(['pick'])

// read when the menu opens, so its times and "Template only" are current
const now = ref(Date.now())
const choices = computed(() => props.rows.map(toChoice))
const chosenTo = computed(
  () => findChatRow(props.rows, props.recipient)?.to || props.rows[0].to,
)
const chosen = computed(() =>
  choices.value.find((choice) => choice.to === chosenTo.value),
)
const options = computed(() => [
  {
    group: __('Send to'),
    // the sheet's title already says it
    hideLabel: isPhone.value,
    options: choices.value.map(toOption),
  },
])

// what the line and the menu show of a row
function toChoice(row) {
  return {
    to: row.to,
    phone: formatPhone(row.phone),
    name: row.isMobile
      ? props.doctype === 'CRM Lead'
        ? __('Lead mobile')
        : __('Deal mobile')
      : getChatName(row, props.people),
    icon: row.isMobile ? phoneIcon : avatarIcon(row),
    note: getNote(row),
  }
}

// a menu row: avatar · name (number on hover) · time or "Template only" · check
function toOption(choice) {
  const selected = choice.to === chosenTo.value
  return {
    label: choice.name,
    icon: choice.icon,
    suffix: choice.note,
    selected,
    onClick: () => emit('pick', choice.to),
    slots: {
      label: () =>
        h(Tooltip, { text: choice.phone }, () =>
          h('span', { class: 'truncate text-ink-gray-8' }, choice.name),
        ),
      suffix: () =>
        h('span', { class: 'ms-4 flex items-center gap-2' }, [
          h('span', { class: 'text-p-sm text-ink-gray-5' }, choice.note),
          h('span', {
            class: [
              'lucide-check size-4 text-ink-gray-7',
              { invisible: !selected },
            ],
            'aria-hidden': 'true',
          }),
        ]),
    },
  }
}

// when the person last wrote, while a free-form message still reaches them
function getNote(row) {
  if (row.isMobile) return __('No chat yet')
  const { status } = getChatWindow(row.lastIncoming, now.value)
  return status === 'open'
    ? timeAgo(row.lastIncoming.creation)
    : __('Template only')
}

// a menu row's icon is a component: Avatar for a writer, a phone for the record's number
function avatarIcon(row) {
  const avatar = row.lastIncoming
    ? getWriterAvatar(row.lastIncoming, props.people)
    : { label: getChatName(row, props.people) }
  return asIcon(() => h(Avatar, { size: 'sm', ...avatar }))
}

const phoneIcon = asIcon(() =>
  h('span', { class: 'flex size-5 items-center justify-center' }, [
    h('span', {
      class: 'lucide-smartphone size-4 text-ink-gray-6',
      'aria-hidden': 'true',
    }),
  ]),
)

// a menu sizes its icon with a class: an avatar keeps its own size
function asIcon(render) {
  render.inheritAttrs = false
  return markRaw(render)
}
</script>
