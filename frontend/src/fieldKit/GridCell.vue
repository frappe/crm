<!-- A grid cell with what CRM decides per row: a script's `table.column:row` properties,
     the column's own Link filters read against the row, a fetched value that reads once
     its Link is set, and CRM's control where the kit has none (a Deal's grouped contact). -->
<template>
  <span v-if="cell.hidden" class="w-full" />
  <ReadOnlyField
    v-else-if="drawsReadValue(cell)"
    v-bind="$attrs"
    class="w-full"
    :field="cell"
  />
  <component
    :is="control ?? getFieldComponent(cell.fieldtype)"
    v-else
    v-bind="$attrs"
    class="w-full"
    :field="cell"
  />
</template>

<script setup>
import { isFetchedFromLink } from '@/utils/fetchFrom'
import { parseLinkFilters } from '@/utils/fieldTransforms'
import { getFieldComponent } from '@framework/ui/FormLayout'
import {
  ParentDocKey,
  ReadOnlyField,
  drawsReadValue,
} from '@framework/ui/fields'
import { computed, inject } from 'vue'
import { toFieldPatch } from './scriptPatch'

defineOptions({ inheritAttrs: false })

const props = defineProps({
  /** The column as the kit resolved it for this row. */
  field: { type: Object, required: true },
  row: { type: Object, required: true },
  /** A script's properties for this row's cell, from `table.column:row`. */
  rowProperties: { type: Function, default: null },
  /** The column's DocField `link_filters`. */
  linkFilters: { type: [String, Array], default: null },
  fetchFrom: { type: String, default: null },
  /** The control to draw; the registry's for the fieldtype when absent. */
  control: { type: [Object, Function], default: null },
})

const parentDoc = inject(ParentDocKey, null)

const cell = computed(() => {
  // without the column's `ui`, which names this cell: the kit reads it as the control to draw
  const { meta, override } = toFieldPatch(props.rowProperties?.(props.row))
  const field = { ...props.field, ui: undefined, ...meta, ...override }
  if (isFetchedFromLink({ fetch_from: props.fetchFrom }, props.row))
    field.readOnly = true
  // the DocField's filters win over a script's, as on desk
  const docFilters = parseLinkFilters(props.linkFilters, {
    doc: props.row,
    parent: parentDoc?.value,
  })
  if (docFilters) field.filters = { ...field.filters, ...docFilters }
  return field
})
</script>
