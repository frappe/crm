<!-- A generic list cell a list script draws: the row actions menu, or a
     column's `component`, or its `format` text in a `badge` or after an `icon`,
     with its `tooltip` on hover. -->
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
  <Badge
    v-else-if="badge"
    :label="String(formatCell(override, row) ?? '')"
    variant="subtle"
    :theme="badge"
  />
  <Tooltip v-else :text="tooltip" :disabled="!tooltip">
    <div
      v-if="icon"
      class="flex min-w-0 items-center gap-1.5 text-base text-ink-gray-7"
    >
      <Icon :icon="icon" class="size-4 shrink-0" />
      <span class="truncate">{{ formatCell(override, row) }}</span>
    </div>
    <div v-else class="truncate text-base text-ink-gray-7">
      {{ formatCell(override, row) }}
    </div>
  </Tooltip>
</template>

<script setup>
import Icon from '@/components/Icon.vue'
import {
  ROW_ACTIONS_FIELD,
  formatCell,
  getCellProperty,
  getRowActionOptions,
  rawComponent,
} from '@/utils/pageExtensions'
import { Badge, Dropdown, Tooltip } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  // the shared List's column
  column: { type: Object, required: true },
  row: { type: Object, required: true },
  // the script's column: { fieldname, format, badge, icon, tooltip, component }
  override: { type: Object, default: () => ({}) },
  rowActions: { type: Array, default: () => [] },
})

const badge = computed(() =>
  getCellProperty(props.override, 'badge', props.row),
)
const icon = computed(() => getCellProperty(props.override, 'icon', props.row))
const tooltip = computed(() =>
  getCellProperty(props.override, 'tooltip', props.row),
)

const rowOptions = computed(() =>
  props.column.fieldname === ROW_ACTIONS_FIELD
    ? getRowActionOptions(props.rowActions, props.row)
    : [],
)
</script>
