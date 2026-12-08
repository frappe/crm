<!-- The "+" lane after an editable list's last column: search a field and add it as a column. -->
<template>
  <Combobox
    :options="addableOptions"
    :modelValue="null"
    :placeholder="__('Search fields')"
    @update:selectedOption="add"
  >
    <template #trigger>
      <Button
        variant="ghost"
        icon="lucide-plus"
        :aria-label="__('Add column')"
        :tooltip="__('Add column')"
      />
    </template>
  </Combobox>
</template>

<script setup>
import { getColumnOptions } from '@framework/ui/components/ColumnSettings'
import { Button, Combobox } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  // the doctype's meta fields
  fields: { type: Array, default: () => [] },
  // columns CRM draws itself ({key, label}), as the Columns control offers them
  synthetic: { type: Array, default: () => [] },
  // the shown columns' fieldnames
  shown: { type: Array, default: () => [] },
})

const emit = defineEmits(['add'])

// the same field list as the Columns control, less the shown columns
const addableOptions = computed(() => {
  const shown = new Set(props.shown)
  return getColumnOptions(props.fields, props.synthetic).filter(
    (option) => !shown.has(option.fieldname),
  )
})

function add(option) {
  const fieldname = option?.value ?? option?.fieldname ?? option
  if (!fieldname) return
  const label = addableOptions.value.find((o) => o.fieldname === fieldname)
  emit('add', { fieldname, label: label?.label ?? fieldname })
}
</script>
