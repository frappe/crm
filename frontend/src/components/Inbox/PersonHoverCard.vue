<!-- A name in the Inbox pane, with a card on hover: a CRM user's photo, role and email, or a customer's with their title, phone, email and contact. The pane's record gives the customer's details (useRecordPeople); one it does not know shows what the name came with. -->
<template>
  <HoverCard :offset="8" @update:open="onOpen">
    <template #trigger>
      <span
        data-person
        class="cursor-default decoration-[color:var(--outline-gray-3)] underline-offset-4 hover:underline"
      >
        <slot>{{ card.name }}</slot>
      </span>
    </template>
    <div class="flex w-80 flex-col gap-2 p-3">
      <div class="flex items-center gap-3">
        <UserAvatar
          v-if="user"
          :user="user"
          size="2xl"
          class="shrink-0"
          hideStatus
        />
        <Avatar
          v-else
          size="2xl"
          class="shrink-0"
          :label="card.name"
          :image="card.image"
        />
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <div class="truncate text-base-medium text-ink-gray-9">
            {{ card.name }}
          </div>
          <div v-if="card.details" class="truncate text-p-sm text-ink-gray-6">
            {{ card.details }}
          </div>
        </div>
      </div>
      <div v-if="card.phone || card.email || card.route" class="flex flex-col">
        <div
          v-for="line in lines"
          :key="line.icon"
          class="flex h-7 items-center gap-2 text-base text-ink-gray-8"
        >
          <span
            class="size-4 shrink-0 text-ink-gray-6"
            :class="line.icon"
            aria-hidden="true"
          />
          <span class="min-w-0 flex-1 truncate">{{ line.text }}</span>
        </div>
        <Button
          v-if="card.route"
          variant="ghost"
          class="-ml-2 w-fit"
          iconLeft="lucide-external-link"
          :label="__('Open contact')"
          :route="card.route"
        />
      </div>
    </div>
  </HoverCard>
</template>

<script setup>
import UserAvatar from '@/components/UserAvatar.vue'
import { useRecordPeople } from '@/composables/inboxPeople'
import { usersStore } from '@/stores/users'
import { Avatar, Button, HoverCard } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** A CRM user's ID: the card is theirs. */
  user: { type: String, default: '' },
  /** Else a customer, `{ label, email, phone }`, as the pane shows them, with the deal `contact` the server matched. */
  person: { type: Object, default: null },
})

const users = usersStore()
const people = useRecordPeople()

const card = computed(() => (props.user ? userCard() : personCard()))

function userCard() {
  const user = users.getUser(props.user)
  return {
    name: users.getUserLabel(props.user),
    details: user.role ? __(user.role) : '',
    email: user.email,
  }
}

function personCard() {
  const { label, email, phone } = props.person || {}
  const found = people?.find(props.person || {})
  return {
    name: found?.full_name || label,
    image: found?.image,
    details: (found?.details || []).filter(Boolean).join(' · '),
    phone: found?.phone || phone,
    email: found?.email || email,
    route: found?.route,
  }
}

const lines = computed(() =>
  [
    card.value.phone && { icon: 'lucide-phone', text: card.value.phone },
    card.value.email && { icon: 'lucide-mail', text: card.value.email },
  ].filter(Boolean),
)

// a deal's contacts load when a card first opens
function onOpen(open) {
  if (open && !props.user) people?.load()
}
</script>
