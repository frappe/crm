<!-- A child table on a phone: one card per row with its grid columns; a tap opens the row's editor sheet. -->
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
import { getMeta } from '@/stores/meta'
import { usersStore } from '@/stores/users'
import { dayjs } from 'frappe-ui'
import { computed, ref } from 'vue'

const props = defineProps({
  label: { type: String, default: '' },
  /** The grid's columns; the first one names each card. */
  columns: { type: Array, default: () => [] },
  doctype: { type: String, required: true },
  parentDoctype: { type: String, required: true },
  parentFieldname: { type: String, required: true },
  parentDoc: { type: Object, default: () => ({}) },
  readOnly: { type: Boolean, default: false },
})

const emit = defineEmits(['add', 'delete'])

const rows = defineModel({ type: Array, default: () => [] })

const { getFormattedCurrency, getFormattedFloat, getFormattedPercent } =
  getMeta(props.doctype)
const { getUser } = usersStore()

const NO_TEXT = ['Button', 'HTML', 'Text Editor', 'Geolocation', 'Attach Image']

const editing = ref(null)
const fields = computed(() =>
  props.columns.filter((field) => !NO_TEXT.includes(field.fieldtype)),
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
    case 'User':
      return getUser(value)?.full_name || value
    default:
      return String(value)
  }
}

function addRow() {
  emit('add')
  editing.value = rows.value.length - 1
}

function deleteRow() {
  emit('delete', rows.value[editing.value])
  editing.value = null
}
</script>
