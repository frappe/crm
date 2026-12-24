<!-- The gear in a CRM grid's header: the user's columns and their widths, and for a
     manager the row dialog's layout too. -->
<template>
  <Dropdown v-if="isManager()" :options="options" align="end">
    <Button variant="ghost" icon="lucide-settings" :tooltip="__('Settings')" />
  </Dropdown>
  <Button
    v-else
    variant="ghost"
    icon="lucide-settings"
    :tooltip="__('Edit Grid Fields')"
    @click="editColumns = true"
  />
  <GridFieldsEditorModal
    v-if="editColumns"
    v-model="editColumns"
    :doctype="field.options"
    :parentDoctype="parentDoctype"
  />
  <GridRowFieldsModal
    v-if="editRowLayout"
    v-model="editRowLayout"
    :doctype="field.options"
    :parentDoctype="parentDoctype"
    @reload="emit('rowLayoutSaved')"
  />
</template>

<script setup>
import GridFieldsEditorModal from '@/components/Controls/GridFieldsEditorModal.vue'
import GridRowFieldsModal from '@/components/Controls/GridRowFieldsModal.vue'
import { usersStore } from '@/stores/users'
import { Button, Dropdown } from 'frappe-ui'
import { ref } from 'vue'

defineProps({
  /** The Table field, as the kit's grid hands it. */
  field: { type: Object, required: true },
  parentDoctype: { type: String, required: true },
})

const emit = defineEmits(['rowLayoutSaved'])

const { isManager } = usersStore()

const editColumns = ref(false)
const editRowLayout = ref(false)

const options = [
  {
    label: __('Edit Grid Fields'),
    icon: 'lucide-columns-3',
    onClick: () => (editColumns.value = true),
  },
  {
    label: __('Edit Row Layout'),
    icon: 'lucide-square-pen',
    onClick: () => (editRowLayout.value = true),
  },
]
</script>
