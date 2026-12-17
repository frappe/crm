<!-- The list's columns at phone width: the desktop's columns, each with where a phone row shows it. -->
<template>
  <SheetDialog v-model:open="open" :title="__('Columns')">
    <p class="text-p-sm text-ink-gray-5">
      {{
        __(
          'A phone row shows the title, the next two columns on one line, and the status. Drag to change what shows.',
        )
      }}
    </p>
    <Draggable
      :modelValue="columns"
      item-key="key"
      handle=".column-handle"
      class="flex flex-col"
      data-no-sheet-drag
      @update:modelValue="(value) => (columns = value)"
    >
      <template #item="{ element: column }">
        <div
          class="flex h-11 items-center gap-2 border-b border-outline-gray-1 bg-surface-base"
        >
          <span
            class="column-handle lucide-grip-vertical size-4 shrink-0 cursor-grab touch-none text-ink-gray-4"
            :aria-label="__('Drag to reorder')"
          />
          <span class="min-w-0 flex-1 truncate text-base text-ink-gray-8">
            {{ __(column.label) }}
          </span>
          <span class="shrink-0 text-sm text-ink-gray-5">
            {{ roleOf(column) }}
          </span>
          <Button
            variant="ghost"
            icon="lucide-x"
            :aria-label="__('Remove {0}', [__(column.label)])"
            @click="remove(column)"
          />
        </div>
      </template>
    </Draggable>
    <SheetPicker
      :modelValue="''"
      :options="addable"
      :sheetTitle="__('Add a column')"
      @update:modelValue="add"
    >
      <template #target="{ togglePopover }">
        <Button
          class="self-start"
          variant="ghost"
          iconLeft="lucide-plus"
          :label="__('Add a column')"
          @click="togglePopover"
        />
      </template>
    </SheetPicker>
  </SheetDialog>
</template>

<script setup>
import SheetPicker from '@/components/Controls/SheetPicker.vue'
import SheetDialog from '@/components/SheetDialog.vue'
import { getPhoneRowParts } from '@/utils/genericListPhone'
import { getCrmColumns } from '@/utils/genericListView'
import { getColumnOptions } from '@framework/ui/components/ColumnSettings'
import { computed } from 'vue'
import Draggable from 'vuedraggable'

const props = defineProps({
  fields: { type: Array, default: () => [] },
  meta: { type: Object, default: null },
})

const open = defineModel('open', { type: Boolean, default: false })
// CRM's columns, as the view's settings keep them
const columns = defineModel('columns', { type: Array, default: () => [] })

// columns CRM draws itself, offered beside the meta fields, as on desktop
const SYNTHETIC = [{ key: '_liked_by', label: __('Like') }]

const parts = computed(() => getPhoneRowParts(columns.value, props.meta))

const addable = computed(() => {
  const shown = new Set(columns.value.map((c) => c.key))
  return getColumnOptions(props.fields, SYNTHETIC)
    .filter((option) => !shown.has(option.fieldname))
    .map((option) => ({ label: __(option.label), value: option.fieldname }))
})

function roleOf(column) {
  const { titleKey, status, time, line } = parts.value
  if (column.key === titleKey) return __('Row title')
  if ([status?.key, time?.key].includes(column.key)) return __('Right side')
  if (line.includes(column)) return __('Second line')
  return __('Desktop only')
}

function remove(column) {
  columns.value = columns.value.filter((c) => c.key !== column.key)
}

function add(fieldname) {
  const option = getColumnOptions(props.fields, SYNTHETIC).find(
    (o) => o.fieldname === fieldname,
  )
  if (!option) return
  const [column] = getCrmColumns([option], props.fields)
  columns.value = [...columns.value, column]
}
</script>
