<!-- A footer cell of an editable list: the column's calculation, or "+ Calculate" in an empty slot. -->
<template>
  <Dropdown
    v-if="field && (calculation || canAdd)"
    v-model:open="open"
    :options="options"
    :align="column.align === 'right' ? 'end' : 'start'"
    side="top"
  >
    <button
      type="button"
      class="list-calc-trigger flex h-full min-w-0 flex-1 items-center gap-1.5 whitespace-nowrap rounded-4 outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
      :class="column.align === 'right' ? 'justify-end' : 'justify-start'"
      :aria-label="ariaLabel"
      @contextmenu.prevent="open = true"
    >
      <template v-if="calculation">
        <span class="text-sm text-ink-gray-5">{{ label }}</span>
        <span class="truncate text-base tabular-nums text-ink-gray-8">
          {{ text }}
        </span>
      </template>
      <span
        v-else
        class="list-calc-add inline-flex items-center gap-1 text-sm text-ink-gray-4"
      >
        <LucidePlus class="size-3.5" />
        {{ __('Calculate') }}
      </span>
    </button>
  </Dropdown>
</template>

<script setup>
import {
  formatCalculation,
  getCalculationKeys,
  getCalculationLabel,
  getCalculationMenuLabel,
} from '@/utils/listCalculations'
import { Dropdown } from 'frappe-ui'
import { computed, ref } from 'vue'

const props = defineProps({
  // the shared List's column
  column: { type: Object, required: true },
  // the field the column calculates over; none draws an empty cell
  field: { type: Object, default: null },
  // the saved key, such as 'sum'
  calculation: { type: String, default: null },
  value: { type: [Number, String], default: null },
  formatters: { type: Object, default: () => ({}) },
  // an empty slot offers "+ Calculate" (an editable list); otherwise it stays blank
  canAdd: { type: Boolean, default: true },
})

const emit = defineEmits(['set'])

const open = ref(false)

const label = computed(() => getCalculationLabel(props.calculation))
const text = computed(() =>
  formatCalculation(
    props.calculation,
    props.value,
    props.field,
    props.formatters,
  ),
)
const ariaLabel = computed(() =>
  props.calculation
    ? `${props.column.label}: ${label.value} ${text.value}`
    : __('Calculate {0}', [props.column.label]),
)

// the keys the fieldtype offers, Filled % named apart from Filled, None to drop it
const options = computed(() => {
  const keys = getCalculationKeys(props.field.fieldtype).map((key) => ({
    label: getCalculationMenuLabel(key),
    selected: key === props.calculation,
    onClick: () => emit('set', key),
  }))
  if (!props.calculation) return keys
  const none = { label: __('None'), onClick: () => emit('set', null) }
  return [
    { group: 'none', hideLabel: true, options: [none] },
    { group: 'keys', hideLabel: true, options: keys },
  ]
})
</script>
