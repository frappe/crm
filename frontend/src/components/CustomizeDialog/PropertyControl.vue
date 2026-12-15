<!-- The control of one All properties row (propertyGroups.js): a switch, a choice, Link filters, a Select's options, a number, text, or a value shown as text (static), padded as an input so its text lines up with theirs. A change goes out as `change` (key, value). -->
<template>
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
    :disabled="!canChange"
    @update:modelValue="
      (rows) => change('options', getOptionsText(rows, field.options))
    "
  />
  <span
    v-else-if="row.kind === 'static'"
    class="truncate border border-transparent px-2.5 text-base text-ink-gray-7"
  >
    {{ staticText }}
  </span>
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
</template>

<script setup>
import { Select, Switch, TextInput } from 'frappe-ui'
import { computed } from 'vue'
import LinkFiltersControl from './LinkFiltersControl.vue'
import { getOptionRows, getOptionsText } from './moreProperties'
import OptionRows from './OptionRows.vue'

const props = defineProps({
  /** One row of getPropertyGroups. */
  row: { type: Object, required: true },
  /** The field as the dialog's state holds it. */
  field: { type: Object, required: true },
  canChange: { type: Boolean, default: false },
})
const emit = defineEmits(['change'])

// a field made here gets its name on Save; its key until then is the dialog's own
const staticText = computed(() =>
  props.field.is_new ? __('Set on Save') : props.field[props.row.key],
)
const change = (key, value) => emit('change', key, value)
</script>
