<!-- The share dialog's add field: a search prompt, or the people picked so far as chips. -->
<template>
  <button
    type="button"
    class="flex min-h-8 w-full flex-wrap items-center gap-1 rounded-4 bg-surface-gray-2 px-2 py-1 text-start text-base hover:bg-surface-gray-3 focus-visible:focus-ring"
  >
    <span v-if="!picked.length" class="flex items-center gap-2 text-ink-gray-4">
      <span class="lucide-search size-4" aria-hidden="true" />
      {{ __('Add people by name or email') }}
    </span>
    <span
      v-for="user in picked"
      :key="user"
      class="flex h-6 items-center gap-1 rounded-full bg-surface-base pl-0.5 pr-2 text-sm text-ink-gray-8 ring-1 ring-outline-gray-2"
    >
      <Avatar
        :label="getUser(user).full_name"
        :image="getUser(user).user_image"
        size="xs"
      />
      {{ getUser(user).full_name }}
    </span>
  </button>
</template>

<script setup>
import { usersStore } from '@/stores/users'
import { Avatar } from 'frappe-ui'

defineProps({
  picked: { type: Array, required: true },
})

const { getUser } = usersStore()
</script>
