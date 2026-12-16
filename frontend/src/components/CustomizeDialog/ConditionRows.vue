<!-- Condition rows of field, operator and value under one "and" / "or", and "Add condition". Rows start from `condition` and are this editor's own from then on; each change emits `change` with the complete rows. Used by the condition editor (ConditionEditor) and the Link filters editor (LinkFiltersControl). -->
<template>
  <div
    v-for="(row, index) in rows"
    :key="row.key"
    data-condition-row
    class="grid h-10 grid-cols-[4.5rem_11rem_8.5rem_minmax(0,1fr)_1.75rem] items-center gap-2"
  >
    <span v-if="index === 0" class="pl-2 text-base text-ink-gray-6">
      {{ __('If') }}
    </span>
    <Select
      v-else-if="index === 1 && canOr"
      :modelValue="join"
      :options="joins"
      size="md"
      @update:modelValue="setJoin"
    />
    <span v-else class="pl-2 text-base text-ink-gray-6">
      {{ joinWord }}
    </span>
    <Combobox
      :modelValue="row.fieldname || null"
      :options="fieldOptions"
      size="md"
      openOnFocus
      :placeholder="__('Field')"
      :emptyText="__('No field matches')"
      @update:modelValue="(fieldname) => setField(row, fieldname)"
    />
    <Select
      :modelValue="row.operator"
      :options="getOperators(fields[row.fieldname])"
      size="md"
      :disabled="!row.fieldname"
      @update:modelValue="(operator) => setOperator(row, operator)"
    />
    <ConditionValue
      :field="fields[row.fieldname] || null"
      :operator="row.operator"
      :modelValue="row.value"
      @update:modelValue="(value) => setValue(row, value)"
    />
    <Tooltip :text="__('Remove condition')">
      <Button
        variant="ghost"
        icon="lucide-x"
        :aria-label="__('Remove condition')"
        @click="remove(index)"
      />
    </Tooltip>
  </div>
  <div class="flex h-10 items-center pl-[5rem]">
    <Button
      variant="ghost"
      icon-left="lucide-plus"
      :label="__('Add condition')"
      class="-ml-2"
      @click="rows.push(blank())"
    />
  </div>
</template>

<script setup>
import { Button, Combobox, Select, Tooltip } from 'frappe-ui'
import { computed, ref } from 'vue'
import { getConditionFields } from './conditionPresets'
import { MANY, NO_VALUE, getOperators, isRowComplete } from './conditionText'
import ConditionValue from './ConditionValue.vue'
import { typeIcon } from './fieldTypes'

const props = defineProps({
  /** The rows to start from, `{ join, rows }` as readCondition gives them; read once. */
  condition: { type: Object, required: true },
  /** The fields a row can name, by fieldname. */
  fields: { type: Object, required: true },
  /** A field no row can name: the one the condition is on. */
  ownFieldname: { type: String, default: '' },
  /** Rows can be joined by "or"; else always "and". */
  canOr: { type: Boolean, default: true },
})
const emit = defineEmits(['change'])

const joins = [
  { label: __('and'), value: 'and' },
  { label: __('or'), value: 'or' },
]
let rowCount = 0
const blank = () => ({
  key: ++rowCount,
  fieldname: '',
  operator: 'eq',
  value: '',
})
const join = ref(props.condition.join)
const joinWord = computed(() => (join.value === 'or' ? __('or') : __('and')))
const rows = ref(
  props.condition.rows.length
    ? props.condition.rows.map((row) => ({ ...row, key: ++rowCount }))
    : [blank()],
)

const fieldOptions = computed(() => {
  const usable = getConditionFields(props.fields, props.ownFieldname)
  const used = rows.value
    .map((row) => props.fields[row.fieldname])
    .filter((field) => field && !usable.includes(field))
  return [...usable, ...used].map((field) => ({
    label: field.label ? __(field.label) : field.fieldname,
    value: field.fieldname,
    icon: typeIcon(field.fieldtype),
  }))
})

function write() {
  emit('change', { join: join.value, rows: rows.value.filter(isRowComplete) })
}
function setField(row, fieldname) {
  row.fieldname = fieldname ?? ''
  const operators = getOperators(props.fields[row.fieldname])
  if (!operators.some((one) => one.value === row.operator))
    row.operator = operators[0].value
  row.value = MANY.includes(row.operator) ? [] : ''
  write()
}
function setOperator(row, operator) {
  if (NO_VALUE.includes(operator)) row.value = ''
  else if (MANY.includes(operator) && !Array.isArray(row.value))
    row.value = row.value === '' ? [] : [row.value]
  else if (!MANY.includes(operator) && Array.isArray(row.value))
    row.value = row.value[0] ?? ''
  row.operator = operator
  write()
}
function setValue(row, value) {
  row.value = value
  write()
}
function setJoin(value) {
  join.value = value
  write()
}
function remove(index) {
  rows.value.splice(index, 1)
  if (!rows.value.length) rows.value.push(blank())
  write()
}
</script>
