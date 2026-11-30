<!-- A Date field on a phone: the date, which opens a month calendar in a bottom sheet. -->
<template>
  <PickerTrigger
    :display="display"
    :placeholder="placeholder"
    :disabled="disabled"
    :aria-label="sheetTitle"
    :aria-expanded="open"
    @click="open = true"
  />
  <BottomSheet v-model:open="open" :title="sheetTitle">
    <div class="flex flex-col gap-3 px-4 pb-8">
      <DateCalendar
        :model-value="modelValue || ''"
        :today-label="__('Today')"
        class="mx-auto"
        @select="choose"
        @today="choose"
      />
      <Button
        v-if="modelValue && !required"
        size="lg"
        :label="__('Clear')"
        @click="choose('')"
      />
    </div>
  </BottomSheet>
</template>

<script setup>
import PickerTrigger from '@/components/Controls/PickerTrigger.vue'
import { useBackClose } from '@/composables/phone'
import { BottomSheet, Button, dayjs } from 'frappe-ui'
import { DateCalendar } from 'frappe-ui/experimental'
import { computed, ref } from 'vue'

const props = defineProps({
  /** `YYYY-MM-DD`, or empty. */
  modelValue: { type: String, default: '' },
  sheetTitle: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  required: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue', 'change'])

const open = ref(false)

useBackClose(
  () => open.value,
  () => (open.value = false),
)

const display = computed(() =>
  props.modelValue ? dayjs(props.modelValue).format('D MMM YYYY') : '',
)

function choose(date) {
  emit('update:modelValue', date)
  emit('change', date)
  open.value = false
}
</script>
