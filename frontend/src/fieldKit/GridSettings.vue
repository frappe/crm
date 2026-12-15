<!-- The gear in a CRM grid's header: the user's columns and their widths, and for a
     manager on a computer the row dialog's layout too, in the Customize dialog on
     this table's row part. -->
<template>
  <Dropdown v-if="canEditRowLayout" :options="options" align="end">
    <Button variant="ghost" icon="lucide-settings" :tooltip="__('Settings')" />
  </Dropdown>
  <Button
    v-else
    variant="ghost"
    icon="lucide-settings"
    :tooltip="editColumnsItem.label"
    @click="editColumns = true"
  />
  <GridFieldsEditorModal
    v-if="editColumns"
    v-model="editColumns"
    :doctype="field.options"
    :parentDoctype="parentDoctype"
  />
</template>

<script setup>
import GridFieldsEditorModal from '@/components/Controls/GridFieldsEditorModal.vue'
import { GRID_MENUS } from '@/components/ContextMenu/recordMenu'
import { openCustomizeDialog } from '@/components/CustomizeDialog/customizeDialog'
import { OPEN_CUSTOMIZE_DIALOG } from '@/components/CustomizeDialog/keys'
import { rowPartKey } from '@/components/CustomizeDialog/parts'
import { isMobileView } from '@/composables/settings'
import { usersStore } from '@/stores/users'
import { DocKey } from '@framework/ui/fields'
import { Button, Dropdown } from 'frappe-ui'
import { computed, inject, onBeforeUnmount, ref } from 'vue'

const props = defineProps({
  /** The Table field, as the kit's grid hands it. */
  field: { type: Object, required: true },
  parentDoctype: { type: String, required: true },
})

const { isManager } = usersStore()
const record = inject(DocKey, null)
const openOnPage = inject(OPEN_CUSTOMIZE_DIALOG, null)

const editColumns = ref(false)
const canEditRowLayout = computed(() => isManager() && !isMobileView.value)

// on a record page, the page's dialog, which keeps its part in the URL; a
// create form's table, or a row's own table, opens it with no address
function editRowLayout() {
  const doc = record?.value || null
  const part = rowPartKey(props.field.options)
  const table = {
    fieldname: props.field.fieldname,
    label: props.field.label,
    doctype: props.field.options,
  }
  if (openOnPage && doc && !doc.__islocal && !doc.parenttype)
    return openOnPage(part, null, table)
  openCustomizeDialog({
    doctype: props.parentDoctype,
    docname: doc?.__islocal ? '' : doc?.name || '',
    doc,
    initialPart: part,
    table,
  })
}

const editColumnsItem = {
  label: __('Edit Grid Fields'),
  icon: 'lucide-columns-3',
  onClick: () => (editColumns.value = true),
}
const options = [
  editColumnsItem,
  {
    label: __('Edit Row Layout'),
    icon: 'lucide-square-pen',
    onClick: editRowLayout,
  },
]

// its items are its header row's right-click menu too, in Details
const gridMenus = inject(GRID_MENUS, null)
if (gridMenus) {
  gridMenus.set(props.field.fieldname, () => [
    { items: canEditRowLayout.value ? options : [editColumnsItem] },
  ])
  onBeforeUnmount(() => gridMenus.delete(props.field.fieldname))
}
</script>
