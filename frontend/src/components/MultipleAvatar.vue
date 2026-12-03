<template>
  <div
    v-if="avatars?.length"
    class="mr-1.5 flex cursor-pointer items-center"
    :class="[
      avatars?.length > 1 ? 'flex-row-reverse' : 'truncate [&>div]:truncate',
    ]"
  >
    <Tooltip
      v-if="avatars?.length == 1"
      :text="getUser(avatars[0].name).email || avatars[0].name"
    >
      <div class="flex items-center gap-2 text-base">
        <UserAvatar
          :user="avatars[0].name"
          :image="avatars[0].image"
          :label="avatars[0].label"
          :size="size"
        />
        <div class="truncate" :class="labelClass">{{ avatars[0].label }}</div>
      </div>
    </Tooltip>
    <Tooltip
      v-for="avatar in reverseAvatars"
      v-else
      :key="avatar.name"
      :text="getUser(avatar.name).email || avatar.name"
    >
      <span
        class="user-avatar relative -mr-1.5 inline-flex transform transition hover:z-10 hover:scale-110"
        :data-name="avatar.name"
      >
        <UserAvatar
          class="ring-2 ring-outline-base"
          :user="avatar.name"
          :image="avatar.image"
          :label="avatar.label"
          :size="size"
        />
      </span>
    </Tooltip>
  </div>
</template>
<script setup>
import UserAvatar from '@/components/UserAvatar.vue'
import { usersStore } from '@/stores/users'
import { Tooltip } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  avatars: { type: Array, default: () => [] },
  size: { type: String, default: 'md' },
  labelClass: { type: String, default: '' },
})
const { getUser } = usersStore()
const reverseAvatars = computed(() => [...props.avatars].reverse())
</script>
