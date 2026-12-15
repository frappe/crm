<!-- The end of a field's panel: a "More" group that folds, on a hairline, with the properties that fit the field's type (moreProperties.js). -->
<template>
  <div class="mt-2 flex flex-col border-t border-outline-gray-1">
    <!-- a fold title as the panel's others (FieldsToAdd): a Button would put a fill on it -->
    <button
      type="button"
      class="flex h-[42px] w-full shrink-0 select-none items-center gap-1.5 text-left"
      :aria-expanded="isOpen"
      @click="isOpen = !isOpen"
    >
      <span class="text-base font-semibold text-ink-gray-8">
        {{ __('More') }}
      </span>
      <span
        class="size-4 shrink-0 text-ink-gray-5"
        :class="isOpen ? 'lucide-chevron-up' : 'lucide-chevron-down'"
        aria-hidden="true"
      />
    </button>
    <template v-if="isOpen">
      <PropertyRow
        v-for="row in rows"
        :key="row.key"
        :label="row.label"
        :tooltip="row.tooltip"
        :top="row.kind === 'options'"
      >
        <Switch
          v-if="row.kind === 'switch'"
          :modelValue="Boolean(field[row.key]) !== Boolean(row.inverted)"
          :disabled="!canChange"
          @update:modelValue="
            (value) => change(row.key, value !== Boolean(row.inverted) ? 1 : 0)
          "
        />
        <Select
          v-else-if="row.kind === 'select'"
          :modelValue="String(field[row.key] || row.emptyValue || '')"
          :options="row.options"
          size="md"
          class="w-full"
          :disabled="!canChange"
          @update:modelValue="(value) => change(row.key, value)"
        />
        <LinkFiltersControl
          v-else-if="row.kind === 'linkFilters'"
          :field="field"
          :disabled="!canChange"
          @change="change"
        />
        <OptionRows
          v-else-if="row.kind === 'options'"
          :modelValue="getOptionRows(field.options)"
          @update:modelValue="
            (rows) => change('options', getOptionsText(rows, field.options))
          "
        />
        <TextInput
          v-else
          :modelValue="field[row.key]"
          :type="row.kind === 'number' ? 'number' : 'text'"
          size="md"
          class="w-full"
          :placeholder="row.placeholder ?? __('None')"
          :disabled="!canChange"
          @update:modelValue="(value) => change(row.key, value)"
        />
      </PropertyRow>
    </template>
  </div>
</template>

<script setup>
import { Select, Switch, TextInput } from 'frappe-ui'
import { computed } from 'vue'
import LinkFiltersControl from './LinkFiltersControl.vue'
import { getMoreRows, getOptionRows, getOptionsText } from './moreProperties'
import OptionRows from './OptionRows.vue'
import PropertyRow from './PropertyRow.vue'

const props = defineProps({
  /** The field's properties; a change goes out as `change` (key, value). */
  field: { type: Object, required: true },
  canChange: { type: Boolean, default: false },
  /** `{ isRow, isSubmittable }`: which rows fit the part (getMoreRows). */
  part: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['change'])
/** Open or folded; the dialog keeps it from one field to the next. */
const isOpen = defineModel('open', { type: Boolean, default: false })

const rows = computed(() => getMoreRows(props.field, props.part))
const change = (key, value) => emit('change', key, value)
</script>
