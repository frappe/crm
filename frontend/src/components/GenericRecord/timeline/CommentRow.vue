<!-- A comment in the record's timeline: its author edits or deletes it. -->
<template>
  <RecordCommentItem
    :comment="activity"
    :user="getUser().email"
    @changed="emit('changed')"
  />
</template>

<script setup>
import RecordCommentItem from '@/components/GenericRecord/timeline/RecordCommentItem.vue'
import { usersStore } from '@/stores/users'

defineProps({
  activity: { type: Object, required: true },
  tab: { type: String, default: 'activity' },
})

const emit = defineEmits(['changed'])

const { getUser } = usersStore()
</script>
