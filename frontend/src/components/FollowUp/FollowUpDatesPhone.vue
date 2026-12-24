<!-- A follow-up's due date on a phone: the presets as rows, then Pick a date, which shows a month calendar in their place. -->
<template>
  <DateCalendar
    v-if="isPicking"
    :model-value="''"
    :today-label="__('Today')"
    class="mx-auto"
    @select="select"
    @today="select"
  />
  <div v-else class="flex flex-col">
    <button
      v-for="preset in presets"
      :key="preset.key"
      type="button"
      :class="ROW_CLASS"
      :disabled="disabled"
      @click="select(preset.date)"
    >
      <span :class="ICON_CLASS" aria-hidden="true" />
      <span class="flex-1 text-left">{{ preset.label }}</span>
      <span class="text-ink-gray-5">{{ formatDay(preset.date) }}</span>
    </button>
    <button
      type="button"
      :class="ROW_CLASS"
      :disabled="disabled"
      @click="isPicking = true"
    >
      <span :class="ICON_CLASS" aria-hidden="true" />
      <span class="flex-1 text-left">{{ __('Pick a date') }}</span>
    </button>
  </div>
</template>

<script setup>
import { followUpPresets } from '@/utils/task'
import { dayjs } from 'frappe-ui'
import { DateCalendar } from 'frappe-ui/experimental'
import { ref } from 'vue'

const props = defineProps({
  disabled: { type: Boolean, default: false },
})

const emit = defineEmits(['select'])

const ROW_CLASS =
  'flex h-12 items-center gap-3 text-base text-ink-gray-8 active:bg-surface-gray-2 disabled:opacity-50'
const ICON_CLASS = 'lucide-calendar-clock size-5 shrink-0 text-ink-gray-6'

const presets = followUpPresets()
const isPicking = ref(false)

function select(date) {
  if (!date || props.disabled) return
  emit('select', date)
  isPicking.value = false
}

function formatDay(date) {
  return dayjs(date).format('ddd, D MMM')
}
</script>
