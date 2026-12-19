<template>
  <div>
    <div :class="LANES" class="text-base text-ink-gray-5">
      <span>{{ __('Column') }}</span>
      <span>{{ __('First row') }}</span>
      <span>{{ __('CRM field') }}</span>
      <span />
    </div>
    <div
      v-for="column in columns"
      :key="column.index"
      :class="LANES"
      class="text-base"
    >
      <span class="truncate font-medium text-ink-gray-8" :title="column.header">
        {{ column.header }}
      </span>
      <span class="truncate text-ink-gray-5" :title="column.sample">
        {{ column.sample }}
      </span>
      <Combobox
        :model-value="column.target"
        :options="getFieldOptions(column, fields)"
        :disabled="disabled"
        open-on-click
        :aria-label="__('CRM field for {0}', [column.header])"
        @update:model-value="pick(column, $event)"
      />
      <span class="flex items-center">
        <ImportNewField
          v-if="column.target === NEW"
          v-model:open="detailsOpen[column.index]"
          :column="column"
          :whole-file="wholeFile"
          :disabled="disabled"
          @change="Object.assign(column, $event)"
        />
      </span>
    </div>
  </div>
</template>

<script setup>
import ImportNewField from './ImportNewField.vue'
import { NEW, SKIP, getFieldOptions } from './importColumns'
import { Combobox } from 'frappe-ui'
import { reactive } from 'vue'

defineProps({
  columns: { type: Array, required: true },
  fields: { type: Array, required: true },
  wholeFile: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
})

const LANES =
  'grid min-h-10 grid-cols-[8rem_minmax(0,1fr)_14rem_5.5rem] items-center gap-3'

// a column turned into a new field opens its details right away
const detailsOpen = reactive({})

function pick(column, target) {
  column.target = target ?? SKIP
  detailsOpen[column.index] = column.target === NEW
}
</script>
