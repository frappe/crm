<!-- Who holds an Inbox row's record: their avatars, overlapping when several (each ringed in the row's surface, so every initial stays whole; an initial turns white on a grey row so it does not fade into it), their names on hover. -->
<template>
  <Tooltip :text="label">
    <div class="flex shrink-0 items-center" role="img" :aria-label="label">
      <UserAvatar
        v-for="user in users"
        :key="user"
        :user="user"
        size="xs"
        class="-ml-0.5 shrink-0 ring-2 ring-[color:var(--surface-base)] first:ml-0 group-hover:ring-[color:var(--surface-gray-1)] group-hover:[&>div]:bg-surface-base group-data-[state=active]:!ring-[color:var(--surface-gray-2)] group-data-[state=active]:[&>div]:bg-surface-base"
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
