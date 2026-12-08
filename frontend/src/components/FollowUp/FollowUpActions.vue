<template>
  <div class="flex shrink-0 items-center">
    <Button
      variant="ghost"
      icon="lucide-check"
      :tooltip="__('Mark as done')"
      :loading="saving"
      @click="markDone"
    />
    <Popover v-model:open="rescheduling" side="bottom" align="end">
      <template #trigger>
        <div class="flex">
          <Button
            variant="ghost"
            icon="lucide-calendar-sync"
            :tooltip="__('Reschedule')"
          />
        </div>
      </template>
      <template #default>
        <div class="w-56 p-1.5">
          <FollowUpDates :disabled="saving" @select="reschedule" />
        </div>
      </template>
    </Popover>
  </div>
</template>
<script setup>
import FollowUpDates from '@/components/FollowUp/FollowUpDates.vue'
import { useFollowUpChange } from '@/composables/followUp'
import { Popover } from 'frappe-ui'
import { ref } from 'vue'

const props = defineProps({
  task: { type: Object, required: true },
})

const emit = defineEmits(['change'])

const rescheduling = ref(false)
const {
  saving,
  markDone: complete,
  reschedule: moveDate,
} = useFollowUpChange(() => emit('change'))

function markDone() {
  complete(props.task)
}

function reschedule(dueDate) {
  moveDate(props.task, dueDate)
  rescheduling.value = false
}
</script>
