<!-- A generic list cell a list script draws: the row actions menu, or a
     column's `format` or `component`. -->
<template>
  <template v-if="column.fieldname === ROW_ACTIONS_FIELD">
    <Dropdown v-if="rowOptions.length" :options="rowOptions" align="end">
      <Button
        variant="ghost"
        icon="lucide-ellipsis"
        :aria-label="__('Row actions')"
        @click.stop.prevent
      />
    </Dropdown>
  </template>
  <component
    :is="rawComponent(override.component)"
    v-else-if="override.component"
    :row="row"
    :value="row[column.fieldname]"
    :column="column"
  />
  <div v-else class="truncate text-base text-ink-gray-7">
    {{ formatCell(override, row) }}
  </div>
</template>

<script setup>
import {
  ROW_ACTIONS_FIELD,
  formatCell,
  getRowActionOptions,
  rawComponent,
} from '@/utils/pageExtensions'
import { Dropdown } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  // the shared List's column
  column: { type: Object, required: true },
  row: { type: Object, required: true },
  // the script's column: { fieldname, format, component }
  override: { type: Object, default: () => ({}) },
  rowActions: { type: Array, default: () => [] },
})

const rowOptions = computed(() =>
  props.column.fieldname === ROW_ACTIONS_FIELD
    ? getRowActionOptions(props.rowActions, props.row)
    : [],
)
</script>
