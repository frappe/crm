<template>
  <span v-if="people.length" class="flex min-w-0 items-center gap-1">
    <span class="isolate flex shrink-0 -space-x-1.5">
      <!-- each avatar sits above the next, so its status dot stays in view -->
      <Tooltip
        v-for="(person, index) in visible"
        :key="person.id"
        :text="person.name"
      >
        <UserAvatar
          :data-user="person.id"
          class="ring-2 ring-outline-base transition hover:!z-10 hover:scale-110"
          :style="{ zIndex: visible.length - index }"
          :user="person.id"
          :label="person.name"
          :image="person.image"
          size="sm"
        />
      </Tooltip>
      <span
        v-if="overflow"
        class="grid size-5 place-items-center rounded-full bg-surface-gray-3 text-xs font-medium text-ink-gray-7"
      >
        +{{ overflow }}
      </span>
    </span>
    <!-- one person has room for a name; a stack speaks through its tooltips -->
    <span v-if="people.length === 1" class="truncate text-base text-ink-gray-7">
      {{ people[0].name }}
    </span>
  </span>
</template>

<script setup>
import UserAvatar from '@/components/UserAvatar.vue'
import { usersStore } from '@/stores/users'
import { Tooltip } from 'frappe-ui'
import { computed } from 'vue'

const MAX_AVATARS = 3

const props = defineProps({
  // user ids, as `_assign` lists them
  users: { type: Array, default: () => [] },
})

const { getUser } = usersStore()

const people = computed(() =>
  props.users.map((id) => {
    const user = getUser(id)
    return { id, name: user?.full_name || id, image: user?.user_image }
  }),
)
const visible = computed(() => people.value.slice(0, MAX_AVATARS))
const overflow = computed(() => Math.max(0, people.value.length - MAX_AVATARS))
</script>
