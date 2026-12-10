<!-- A Table field in a CRM form: the kit's grid and row dialog, with CRM's columns (the
     user's pick and widths, a script's properties), the Grid Row layout in the dialog,
     the gear for both, and `editable_grid`. Cell and row edits reach the page scripts
     through the adapter's commit channel. -->
<template>
  <component
    :is="KitTableField"
    v-bind="$attrs"
    :field="table"
    :modelValue="modelValue"
  />
</template>

<script setup>
import { getMeta } from '@/stores/meta'
import { RecordLinkKey, getFieldComponent } from '@framework/ui/FormLayout'
import { DocKey, TableSettingsKey } from '@framework/ui/fields'
import { createResource } from 'frappe-ui'
import { computed, h, inject, provide } from 'vue'
import GridSettings from './GridSettings.vue'
import { toTableNode } from './gridTable'

defineOptions({ inheritAttrs: false })

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: Array, default: () => [] },
  /** The record's doctype, the grid's parent. */
  parentDoctype: { type: String, required: true },
  /** The scripts' field properties on the record, `table.column` keys included. */
  overrides: { type: Object, default: () => ({}) },
  /** CRM's users, the only ones a User column offers. */
  users: { type: Array, default: () => [] },
  /** Runs a Button column's click, with its row. */
  runButton: { type: Function, default: null },
})

const KitTableField = getFieldComponent('Table')
const childDoctype = props.field.options
const { doctypesMeta, getGridViewSettings } = getMeta(childDoctype)
const record = inject(DocKey, null)

const rowTabs = createResource({
  url: 'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_fields_layout',
  method: 'GET',
  cache: ['Grid Row', childDoctype, props.parentDoctype],
  params: {
    doctype: childDoctype,
    type: 'Grid Row',
    parent_doctype: props.parentDoctype,
  },
  auto: true,
})

const table = computed(() =>
  toTableNode(props.field, {
    doc: record?.value || {},
    doctype: props.parentDoctype,
    overrides: props.overrides,
    users: props.users,
    childDoctype,
    childFields: doctypesMeta[childDoctype]?.fields,
    editable: Boolean(doctypesMeta[childDoctype]?.editable_grid ?? 1),
    gridView: getGridViewSettings(props.parentDoctype),
    rowTabs: rowTabs.data,
    runButton: props.runButton,
  }),
)

provide(TableSettingsKey, (settings) =>
  h(GridSettings, {
    field: settings.field,
    parentDoctype: props.parentDoctype,
    onRowLayoutSaved: () => rowTabs.reload(),
  }),
)
// a Link in a cell or the row dialog does not leave the record and its unsaved rows
provide(RecordLinkKey, null)
</script>
