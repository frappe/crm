<!-- A child table on a phone: one card per row with its grid columns; a tap opens the row's
     editor sheet. Phone forms keep CRM's own fields (PhoneFieldLayout) until the phone layouts
     move to the field kit. -->
<template>
  <div class="flex flex-col gap-2 text-base">
    <div v-if="label" class="flex items-center gap-2 text-sm text-ink-gray-5">
      {{ __(label) }}
      <span class="tabular-nums text-ink-gray-4">{{ rows.length }}</span>
    </div>
    <button
      v-for="(row, index) in rows"
      :key="row.name || index"
      type="button"
      class="flex flex-col gap-2 rounded-5 border border-outline-gray-2 px-3 py-2.5 text-left hover:bg-surface-gray-1"
      @click="editing = index"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="truncate text-base-medium text-ink-gray-8">
          {{ getText(fields[0], row) || __('Row {0}', [index + 1]) }}
        </span>
        <span class="shrink-0 text-xs tabular-nums text-ink-gray-4">
          #{{ index + 1 }}
        </span>
      </div>
      <div v-if="fields.length > 1" class="grid grid-cols-2 gap-x-3 gap-y-1.5">
        <div
          v-for="field in fields.slice(1)"
          :key="field.fieldname"
          class="flex min-w-0 flex-col"
        >
          <span class="truncate text-xs text-ink-gray-5">
            {{ __(field.label) }}
          </span>
          <span class="truncate text-sm text-ink-gray-7">
            {{ getText(field, row) || '—' }}
          </span>
        </div>
      </div>
    </button>
    <div
      v-if="!rows.length"
      class="rounded-5 border border-dashed border-outline-gray-2 px-3 py-4 text-center text-sm text-ink-gray-5"
    >
      {{ __('No rows') }}
    </div>
    <Button
      v-if="!readOnly"
      class="self-start"
      :label="__('Add Row')"
      iconLeft="lucide-plus"
      @click="addRow"
    />
    <GridRowModal
      v-if="editing !== null && rows[editing]"
      :modelValue="true"
      :index="editing"
      :data="rows[editing]"
      :doctype="doctype"
      :parentDoctype="parentDoctype"
      :parentFieldname="parentFieldname"
      :canDelete="!readOnly"
      @update:modelValue="(open) => !open && (editing = null)"
      @delete="deleteRow"
    />
  </div>
</template>

<script setup>
import GridRowModal from '@/components/Controls/GridRowModal.vue'
import { gridColumns } from '@/fieldKit/gridTable'
import { getMeta } from '@/stores/meta'
import { usersStore } from '@/stores/users'
import { mapField, newRowValues } from '@framework/ui/FormLayout'
import { dayjs } from 'frappe-ui'
import { computed, inject, provide, ref, toRef } from 'vue'

const props = defineProps({
  label: { type: String, default: '' },
  doctype: { type: String, required: true },
  parentDoctype: { type: String, required: true },
  parentFieldname: { type: String, required: true },
  parentDoc: { type: Object, default: () => ({}) },
  readOnly: { type: Boolean, default: false },
})

const rows = defineModel({ type: Array, default: () => [] })

const {
  doctypesMeta,
  getGridViewSettings,
  getFormattedCurrency,
  getFormattedFloat,
  getFormattedPercent,
} = getMeta(props.doctype)
const { getUser } = usersStore()
const overrides = inject(
  'fieldPropertyOverrides',
  computed(() => ({})),
)
const triggerOnRowAdd = inject('triggerOnRowAdd', () => {})
const triggerOnRowRemove = inject('triggerOnRowRemove', () => {})

// the row sheet's fields (Field.vue) read their record and the table's state from here
provide('parentDoc', toRef(props, 'parentDoc'))
provide(
  'gridReadOnly',
  computed(() => props.readOnly),
)

const childFields = computed(() => doctypesMeta[props.doctype]?.fields || [])
// the first column names each card; a script's column properties apply (`table.column`)
const columns = computed(() =>
  gridColumns(childFields.value, getGridViewSettings(props.parentDoctype))
    .map((field) => ({
      ...field,
      ...overrides.value?.[`${props.parentFieldname}.${field.fieldname}`],
    }))
    .filter((field) => !field.hidden),
)

const NO_TEXT = ['Button', 'HTML', 'Text Editor', 'Geolocation', 'Attach Image']

const editing = ref(null)
const fields = computed(() =>
  columns.value.filter((field) => !NO_TEXT.includes(field.fieldtype)),
)

function getText(field, row) {
  const value = row?.[field?.fieldname]
  if (value === undefined || value === null || value === '') return ''
  switch (field.fieldtype) {
    case 'Check':
      return value ? __('Yes') : __('No')
    case 'Currency':
      return getFormattedCurrency(field.fieldname, row, props.parentDoc)
    case 'Float':
      return getFormattedFloat(field.fieldname, row)
    case 'Percent':
      return getFormattedPercent(field.fieldname, row)
    case 'Date':
      return dayjs(value).format('D MMM YYYY')
    case 'Datetime':
      return dayjs(value).format('D MMM YYYY, h:mm a')
    case 'Link':
    case 'User':
      return field.options === 'User'
        ? getUser(value)?.full_name || value
        : String(value)
    default:
      return String(value)
  }
}

// a new row is a row as CRM makes one (see the scripts' addRow)
function addRow() {
  const row = {
    ...newRowValues(childFields.value.map((field) => mapField(field, {}))),
    name: Math.random().toString(36).slice(2, 12),
    __islocal: true,
    idx: rows.value.length + 1,
    doctype: props.doctype,
    parentfield: props.parentFieldname,
    parenttype: props.parentDoctype,
  }
  // the parent's rows update on its next render, so this row is addressed by itself
  const next = [...rows.value, row]
  rows.value = next
  editing.value = next.length - 1
  triggerOnRowAdd(row)
}

function deleteRow() {
  const removed = rows.value[editing.value]
  const left = rows.value.filter((row) => row !== removed)
  left.forEach((row, index) => (row.idx = index + 1))
  rows.value = left
  editing.value = null
  triggerOnRowRemove(new Set([removed.name]), left, [removed])
}
</script>
