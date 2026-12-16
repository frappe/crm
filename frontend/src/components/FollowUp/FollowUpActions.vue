<template>
  <div class="flex shrink-0 items-center">
    <Button
      variant="ghost"
      icon="lucide-check"
      :tooltip="items.done.label"
      :loading="saving"
      @click="markDone"
    />
    <Popover v-model:open="rescheduling" side="bottom" align="end">
      <template #trigger>
        <div class="flex">
          <Button
            variant="ghost"
            icon="lucide-calendar-sync"
            :tooltip="items.reschedule.label"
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
import { afterMenuCloses } from '@/components/GenericRecord/customize/menuFocus'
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

// the buttons' actions, which the Next step's right-click menu lists too
const items = {
  done: { label: __('Mark as done'), icon: 'lucide-check', onClick: markDone },
  reschedule: {
    label: __('Reschedule'),
    icon: 'lucide-calendar-sync',
    // a menu's item opens the dates once the menu has handed back the focus
    onClick: () => afterMenuCloses(() => (rescheduling.value = true)),
  },
}
defineExpose({ items: Object.values(items) })

function reschedule(dueDate) {
  moveDate(props.task, dueDate)
  rescheduling.value = false
}
</script>
