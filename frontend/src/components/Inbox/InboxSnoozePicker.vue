<!-- Snooze's "Pick date and time", for the pane's Snooze menu and a list row's menu: a dialog, or a bottom sheet on a phone. -->
<template>
  <DatePickerSheet
    v-if="isPhone"
    :open="sheetOpen"
    @update:open="onSheetOpen"
    :title="__('Snooze until')"
    :modelValue="typed"
    withTime
    required
    :confirmLabel="__('Snooze')"
    @update:modelValue="snoozeUntilTyped"
  />
  <Dialog
    v-else
    v-model="open"
    :title="__('Snooze until')"
    size="sm"
    :actions="[
      {
        label: __('Snooze'),
        variant: 'solid',
        disabled: !isFuture,
        onClick: snoozeUntilPicked,
      },
    ]"
  >
    <DateTimePicker
      v-model="picked"
      :format="displayFormat"
      :placeholder="__('Pick a date and time')"
    />
  </Dialog>
</template>

<script setup>
import DatePickerSheet from '@/components/Controls/DatePickerSheet.vue'
import { toSystemTime } from '@/composables/event'
import { isPhone } from '@/composables/phone'
import { getFormat } from '@/utils'
import { timeFormat } from '@/utils/inbox'
import { DateTimePicker, Dialog, dayjsLocal, toast } from 'frappe-ui'
import { computed, nextTick, ref, watch } from 'vue'

const open = defineModel('open', { type: Boolean, default: false })

/** `snooze`: `{ until }` in the system's time zone. */
const emit = defineEmits(['snooze'])

// the system's date format and time format, without seconds
const displayFormat = `${getFormat('', '', true, false, false)} ${timeFormat()}`
// DateTimePicker gives the picked time in the system's time zone
const picked = ref('')
const isFuture = computed(
  () => Boolean(picked.value) && isAfterNow(picked.value),
)
const isAfterNow = (time) =>
  toSystemTime(dayjsLocal().format('YYYY-MM-DD HH:mm:ss')) < time
// the phone's sheet gives the typed time in the user's time zone, and starts at the next whole hour
const typed = ref('')
watch(open, (isOpen) => {
  if (!isOpen) return
  picked.value = ''
  typed.value = dayjsLocal()
    .add(1, 'hour')
    .startOf('hour')
    .format('YYYY-MM-DD HH:mm:ss')
})

// the sheet closes itself on a pick; a time in the past opens it again, still open to the caller
const sheetOpen = ref(false)
watch(open, (isOpen) => (sheetOpen.value = isOpen), { immediate: true })
let retyping = false
function onSheetOpen(isOpen) {
  sheetOpen.value = isOpen
  if (!isOpen && !retyping) open.value = false
}

// the caller reads its pick before the dialog closes; time passes while it is open
function snoozeUntilPicked() {
  if (!isAfterNow(picked.value))
    return toast.error(__('Pick a time in the future'))
  emit('snooze', { until: picked.value })
  open.value = false
}

function snoozeUntilTyped(value) {
  if (value <= dayjsLocal().format('YYYY-MM-DD HH:mm:ss')) {
    typed.value = value
    retyping = true
    nextTick(() => {
      retyping = false
      sheetOpen.value = true
    })
    return toast.error(__('Pick a time in the future'))
  }
  emit('snooze', { until: toSystemTime(value) })
}
</script>
