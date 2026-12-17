<!-- Snooze's "Pick date and time", for the pane's Snooze menu and a list row's menu: a dialog, or a bottom sheet on a phone. -->
<template>
  <DatePickerSheet
    v-if="isPhone"
    v-model:open="open"
    :title="__('Snooze until')"
    :modelValue="typed"
    withTime
    required
    @update:modelValue="snoozeUntilTyped"
  />
  <Dialog
    v-else
    v-model="open"
    :options="{
      title: __('Snooze until'),
      size: 'sm',
      actions: [
        {
          label: __('Snooze'),
          variant: 'solid',
          disabled: !isFuture,
          onClick: snoozeUntilPicked,
        },
      ],
    }"
  >
    <template #body-content>
      <DateTimePicker
        v-model="picked"
        :placeholder="__('Pick a date and time')"
      />
    </template>
  </Dialog>
</template>

<script setup>
import DatePickerSheet from '@/components/Controls/DatePickerSheet.vue'
import { toSystemTime } from '@/composables/event'
import { isPhone } from '@/composables/phone'
import { DateTimePicker, Dialog, dayjsLocal, toast } from 'frappe-ui'
import { computed, nextTick, ref, watch } from 'vue'

const open = defineModel('open', { type: Boolean, default: false })

/** `snooze`: `{ until }` in the system's time zone. */
const emit = defineEmits(['snooze'])

// DateTimePicker gives the picked time in the system's time zone
const picked = ref('')
const isFuture = computed(
  () =>
    Boolean(picked.value) &&
    toSystemTime(dayjsLocal().format('YYYY-MM-DD HH:mm:ss')) < picked.value,
)
// the phone's sheet gives the typed time in the user's time zone, and starts at the next whole hour
const typed = ref('')
let retyping = false
watch(open, (isOpen) => {
  if (!isOpen) return
  if (retyping) return (retyping = false)
  picked.value = ''
  typed.value = dayjsLocal()
    .add(1, 'hour')
    .startOf('hour')
    .format('YYYY-MM-DD HH:mm:ss')
})

function snoozeUntilPicked() {
  open.value = false
  emit('snooze', { until: picked.value })
}

function snoozeUntilTyped(value) {
  if (value <= dayjsLocal().format('YYYY-MM-DD HH:mm:ss')) {
    // the sheet opens again on the time picked, to change it
    // after the sheet has closed itself
    typed.value = value
    nextTick(() => {
      retyping = true
      open.value = true
    })
    return toast.error(__('Pick a time in the future'))
  }
  emit('snooze', { until: toSystemTime(value) })
}
</script>
