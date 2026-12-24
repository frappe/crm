<!-- An email with the old Lead and Deal pages' actions: Reply, Reply all and a follow-up menu. While it waits to go out, the row has Send now, Edit and Delete instead. -->
<template>
  <RecordEmailItem
    :email="activity"
    :doctype="record.doctype"
    :name="record.name"
    :user="getUser().email"
    :menu="activity.pending || scheduled ? [] : emailActions"
    @changed="emit('changed')"
  />
</template>

<script setup>
import RecordEmailItem from '@/components/GenericRecord/timeline/RecordEmailItem.vue'
import { openFollowUpForm, useAddFollowUp } from '@/composables/followUp'
import { usersStore } from '@/stores/users'
import { followUpPresets } from '@/utils/task'
import { toast } from 'frappe-ui'
import { computed, inject } from 'vue'

const props = defineProps({
  activity: { type: Object, required: true },
  tab: { type: String, default: 'activity' },
})

const emit = defineEmits(['changed'])

const record = inject('timelineRecord')
const { getUser } = usersStore()
const { addFollowUp, recordCreated } = useAddFollowUp('email')

const email = computed(() => props.activity.data)
const scheduled = computed(() => email.value.deliveryStatus === 'Scheduled')

const emailActions = computed(() => [
  {
    label: __('Follow up in'),
    items: followUpPresets().map((preset) => ({
      label: preset.label,
      icon: 'lucide-calendar-clock',
      onClick: () => followUp(preset.date),
    })),
  },
  {
    items: [
      {
        label: __('Follow up with more options…'),
        icon: 'lucide-list-plus',
        onClick: () =>
          openFollowUpForm({
            ...followUpFields(),
            afterInsert: () => {
              recordCreated(record.value.doctype)
              emit('changed')
            },
          }),
      },
    ],
  },
])

function followUpFields() {
  return {
    doctype: record.value.doctype,
    docname: record.value.name,
    title: __('Follow up on: {0}', [email.value.subject]),
  }
}

async function followUp(dueDate) {
  try {
    await addFollowUp({ ...followUpFields(), dueDate })
    emit('changed')
  } catch (error) {
    toast.error(error.messages?.[0] || __('Could not add the follow-up'))
  }
}
</script>
