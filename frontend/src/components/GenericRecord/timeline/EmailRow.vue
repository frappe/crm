<!-- An email with the old Lead and Deal pages' actions: Reply, Reply all and a follow-up menu. While it waits to go out, the row has Send now, Edit and Delete instead. -->
<template>
  <RecordEmailItem
    :email="activity"
    :doctype="record.doctype"
    :name="record.name"
    :user="getUser().email"
    :menu="activity.pending || scheduled ? [] : followUps"
    @changed="emit('changed')"
  />
</template>

<script setup>
import RecordEmailItem from '@/components/GenericRecord/timeline/RecordEmailItem.vue'
import { useEmailFollowUps } from '@/components/GenericRecord/timeline/emailFollowUps'
import { usersStore } from '@/stores/users'
import { computed, inject } from 'vue'

const props = defineProps({
  activity: { type: Object, required: true },
  tab: { type: String, default: 'activity' },
})

const emit = defineEmits(['changed'])

const record = inject('timelineRecord')
const { getUser } = usersStore()

const email = computed(() => props.activity.data)
const scheduled = computed(() => email.value.deliveryStatus === 'Scheduled')
const followUps = useEmailFollowUps(record, email, () => emit('changed'))
</script>
