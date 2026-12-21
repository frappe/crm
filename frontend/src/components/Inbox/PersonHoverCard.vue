<!-- A name with its person's card (PersonCard): on hover with a mouse, on a tap in a sheet with a finger. The tap opens only the card, never the row or card the name sits in; a long-press there still opens their menu. A CRM user's card, or a customer's: the pane's record gives the customer's details (useRecordPeople); one it does not know shows what the name came with. -->
<template>
  <template v-if="isTouch">
    <span
      data-person
      role="button"
      class="cursor-pointer"
      @click.stop="openSheet"
    >
      <slot>{{ card.name }}</slot>
    </span>
    <BottomSheet v-model:open="sheetOpen" :aria-label="card.name">
      <PersonCard
        class="px-4 pb-8"
        :card="card"
        :user="user"
        @navigate="sheetOpen = false"
      />
    </BottomSheet>
  </template>
  <HoverCard v-else :offset="8" @update:open="onOpen">
    <template #trigger>
      <span
        data-person
        class="cursor-default decoration-[color:var(--outline-gray-3)] underline-offset-4 hover:underline"
      >
        <slot>{{ card.name }}</slot>
      </span>
    </template>
    <PersonCard class="w-80 p-3" :card="card" :user="user" />
  </HoverCard>
</template>

<script setup>
import PersonCard from '@/components/Inbox/PersonCard.vue'
import { useBackClose } from '@/composables/phone'
import { isTouch } from '@/composables/phoneLayout'
import { useRecordPeople } from '@/composables/inboxPeople'
import { usersStore } from '@/stores/users'
import { BottomSheet, HoverCard } from 'frappe-ui'
import { computed, ref } from 'vue'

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

// a deal's contacts load when a card first opens
function onOpen(open) {
  if (open && !props.user) people?.load()
}

const sheetOpen = ref(false)
useBackClose(
  () => sheetOpen.value,
  () => (sheetOpen.value = false),
)

function openSheet() {
  sheetOpen.value = true
  onOpen(true)
}
</script>
