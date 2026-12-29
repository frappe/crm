<template>
  <Avatar
    :label="label || getUser(user).full_name"
    :image="image === undefined ? getUser(user).user_image : image"
  >
    <template v-if="status" #indicator>
      <span
        class="block size-full rounded-full"
        :class="availability.dotColor(status)"
      />
    </template>
  </Avatar>
</template>
<script setup>
import { availabilityStore } from '@/stores/availability'
import { usersStore } from '@/stores/users'
import { Avatar } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  user: { type: String, default: null },
  // a caller or other non-user shows its own label and image
  label: { type: String, default: '' },
  image: { type: String, default: undefined },
  hideStatus: { type: Boolean, default: false },
})

const { getUser } = usersStore()
const availability = availabilityStore()

const status = computed(() =>
  props.hideStatus ? undefined : availability.crmUserStatus(props.user),
)
</script>
