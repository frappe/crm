<!-- The editor a condition opens: Rules (rows of field, operator and value under one "and" / "or") or Code (the text as written). Each change writes the text at once; opening and closing write nothing. Text the rows cannot read opens on Code with Rules off, and is never rewritten. -->
<template>
  <div class="flex w-[38rem] flex-col">
    <div class="flex h-10 items-center gap-2">
      <span class="text-base-semibold text-ink-gray-9">{{ title }}</span>
      <span class="min-w-0 truncate text-base text-ink-gray-5">
        {{ subject }}
      </span>
      <span class="flex-1" />
      <Tooltip :text="isReadable ? '' : unreadableText">
        <div class="shrink-0">
          <TabButtons
            :modelValue="mode"
            :options="modes"
            @update:modelValue="switchMode"
          />
        </div>
      </Tooltip>
    </div>
    <template v-if="mode === 'rules'">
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
          v-else-if="index === 1"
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
    <template v-else>
      <Textarea
        :modelValue="modelValue"
        :rows="3"
        size="md"
        class="font-mono"
        placeholder='eval:doc.status == "Won"'
        @update:modelValue="(text) => emit('update:modelValue', text ?? '')"
      />
      <p
        v-if="!isReadable"
        class="flex h-10 items-center text-base text-ink-gray-6"
      >
        {{ unreadableText }}
      </p>
    </template>
  </div>
</template>

<script setup>
import {
  Button,
  Combobox,
  Select,
  TabButtons,
  Textarea,
  Tooltip,
} from 'frappe-ui'
import { computed, ref } from 'vue'
import { getConditionFields } from './conditionPresets'
import {
  MANY,
  NO_VALUE,
  getOperators,
  isRowComplete,
  readCondition,
  writeCondition,
} from './conditionText'
import ConditionValue from './ConditionValue.vue'
import { typeIcon } from './fieldTypes'

const props = defineProps({
  /** The condition text. */
  modelValue: { type: String, default: '' },
  /** "Required", "Visible" or "Read-only". */
  title: { type: String, required: true },
  /** The field the condition is on. */
  subject: { type: String, default: '' },
  /** The doctype's fields by fieldname, as the dialog's state holds them. */
  fields: { type: Object, required: true },
  ownFieldname: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue'])

const isReadable = computed(
  () => readCondition(props.modelValue, props.fields) !== null,
)
const unreadableText = __(
  'Rows can’t show this condition. It stays as written.',
)
const mode = ref(isReadable.value ? 'rules' : 'code')
const modes = computed(() => [
  { label: __('Rules'), value: 'rules', disabled: !isReadable.value },
  { label: __('Code'), value: 'code' },
])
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
const join = ref('and')
const joinWord = computed(() => (join.value === 'or' ? __('or') : __('and')))
const rows = ref([blank()])

function load() {
  const read = readCondition(props.modelValue, props.fields)
  if (!read) return false
  join.value = read.join
  rows.value = read.rows.length
    ? read.rows.map((row) => ({ ...row, key: ++rowCount }))
    : [blank()]
  return true
}
load()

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
  const complete = rows.value.filter(isRowComplete)
  emit(
    'update:modelValue',
    writeCondition({ join: join.value, rows: complete }),
  )
}
function switchMode(next) {
  if (next === 'rules' && !load()) return
  mode.value = next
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
