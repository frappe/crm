<template>
  <UserAvatar v-if="source.user" :user="source.user" size="xs" hideStatus />
  <span
    v-else
    :class="[source.icon, 'size-4 shrink-0 text-ink-gray-5']"
    aria-hidden="true"
  />
</template>
<script setup>
import UserAvatar from '@/components/UserAvatar.vue'

/** A person's avatar when they set the status by hand, else the channel's icon. */
defineProps({ source: { type: Object, required: true } })
</script>
