<!-- The record's status in a phone header: a button that opens the status options or next steps in a sheet. -->
<template>
  <DropdownSheet :options="options" :title="__(label)">
    <Button
      :label="__(label)"
      iconRight="lucide-chevron-down"
      :disabled="disabled"
      :loading="loading"
    >
      <template #prefix>
        <IndicatorIcon v-if="colorDot" v-bind="colorDot" />
        <span
          v-else
          class="size-2 rounded-full"
          :class="DOTS[theme] || DOTS.gray"
        />
      </template>
    </Button>
  </DropdownSheet>
  <ConfirmSheet
    :open="Boolean(confirming)"
    :title="confirming?.title"
    :message="__('This cannot be undone.')"
    :confirmLabel="confirming?.label || ''"
    :theme="confirming?.theme || 'gray'"
    @update:open="(open) => !open && (confirming = null)"
    @confirm="confirm"
  />
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import ConfirmSheet from '@/components/GenericRecord/phone/ConfirmSheet.vue'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import { getStatusDotProps } from '@/composables/useRecordStatus'
import { computed } from 'vue'

const props = defineProps({
  label: { type: String, required: true },
  /** The dot's colour: a frappe-ui theme. */
  theme: { type: String, default: 'gray' },
  /** A status doctype's colour (a CRM colour name or a hex code); wins over `theme`. */
  color: { type: String, default: null },
  /** DropdownSheet options: statuses, transitions or Submit / Cancel / Amend. */
  options: { type: Array, default: () => [] },
  disabled: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
})

/** `{ title, label, onConfirm }` while an action waits for a yes. */
const confirming = defineModel('confirming', { type: Object, default: null })

const DOTS = {
  gray: 'bg-surface-gray-5',
  blue: 'bg-surface-blue-7',
  green: 'bg-surface-green-7',
  amber: 'bg-surface-amber-7',
  red: 'bg-surface-red-7',
}

const colorDot = computed(() => getStatusDotProps(props.color))

function confirm() {
  const { onConfirm } = confirming.value
  confirming.value = null
  onConfirm()
}
</script>
