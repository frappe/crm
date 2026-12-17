<!-- Who holds an Inbox row's record: their avatars, overlapping when several, their names on hover. -->
<template>
  <Tooltip :text="label">
    <div class="flex shrink-0 items-center" role="img" :aria-label="label">
      <UserAvatar
        v-for="user in users"
        :key="user"
        :user="user"
        size="sm"
        class="-ml-1.5 shrink-0 ring-2 ring-outline-base first:ml-0"
        hideStatus
      />
    </div>
  </Tooltip>
</template>

<script setup>
import UserAvatar from '@/components/UserAvatar.vue'
import { usersStore } from '@/stores/users'
import { Tooltip } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** User IDs, the session user's first. */
  users: { type: Array, required: true },
})

const { getUserLabel } = usersStore()
const label = computed(() =>
  props.users.map((user) => getUserLabel(user)).join(', '),
)
</script>
