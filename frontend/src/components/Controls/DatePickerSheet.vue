<!-- A month calendar in a bottom sheet, for a Date field on a phone; with `withTime` the
     calendar and a time input pick a datetime, taken with Done (or `confirmLabel`). -->
<template>
  <BottomSheet v-model:open="open" :title="title">
    <div class="flex flex-col gap-3 px-4 pb-8">
      <DateCalendar
        :model-value="date"
        :today-label="__('Today')"
        class="mx-auto"
        @select="pickDate"
        @today="pickDate"
      />
      <TextInput
        v-if="withTime"
        v-model="time"
        type="time"
        size="lg"
        :aria-label="__('Time')"
      />
      <div v-if="canClear || withTime" class="flex gap-2">
        <Button
          v-if="canClear"
          class="flex-1"
          size="lg"
          :label="__('Clear')"
          @click="choose('')"
        />
        <Button
          v-if="withTime"
          class="flex-1"
          size="lg"
          variant="solid"
          :label="confirmLabel || __('Done')"
          :disabled="!date"
          @click="choose(`${date} ${time || '00:00'}:00`)"
        />
      </div>
    </div>
  </BottomSheet>
</template>

<script setup>
import { useBackClose } from '@/composables/phone'
import { BottomSheet, Button, TextInput } from 'frappe-ui'
import { DateCalendar } from 'frappe-ui/experimental'
import { computed, ref, watch } from 'vue'

const props = defineProps({
  /** `YYYY-MM-DD`, with ` HH:mm:ss` after it `withTime`, or empty. */
  modelValue: { type: String, default: '' },
  title: { type: String, default: '' },
  withTime: { type: Boolean, default: false },
  required: { type: Boolean, default: false },
  /** The button that takes a datetime, when "Done" reads wrong for the action. */
  confirmLabel: { type: String, default: '' },
})

const emit = defineEmits(['update:modelValue'])

const open = defineModel('open', { type: Boolean, default: false })

useBackClose(
  () => open.value,
  () => (open.value = false),
)

// the draft the sheet shows, from the value each time it opens
const date = ref('')
const time = ref('')
watch(
  open,
  (isOpen) => {
    if (!isOpen) return
    const [day = '', clock = ''] = (props.modelValue || '').split(' ')
    date.value = day
    time.value = clock.slice(0, 5)
  },
  { immediate: true },
)

const canClear = computed(() => Boolean(props.modelValue) && !props.required)

// a date alone is the value; with a time it waits for Done
function pickDate(day) {
  if (!props.withTime) return choose(day)
  date.value = day
}

function choose(value) {
  emit('update:modelValue', value)
  open.value = false
}
</script>
