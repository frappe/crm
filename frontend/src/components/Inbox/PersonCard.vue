<!-- A person's card: a CRM user's photo, role and email, or a customer's with their title, phone, email and Open contact. PersonHoverCard shows it on hover, or in a sheet on a tap. -->
<template>
  <div class="flex flex-col gap-2">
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
        @click="emit('navigate')"
      />
    </div>
  </div>
</template>

<script setup>
import UserAvatar from '@/components/UserAvatar.vue'
import { Avatar, Button } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** `{ name, image, details, phone, email, route }`, as PersonHoverCard builds it. */
  card: { type: Object, required: true },
  /** A CRM user's ID, for their avatar. */
  user: { type: String, default: '' },
})

/** `navigate`: Open contact was clicked. */
const emit = defineEmits(['navigate'])

const lines = computed(() =>
  [
    props.card.phone && { icon: 'lucide-phone', text: props.card.phone },
    props.card.email && { icon: 'lucide-mail', text: props.card.email },
  ].filter(Boolean),
)
</script>
