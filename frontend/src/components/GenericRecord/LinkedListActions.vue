<!-- The page header's actions while a linkedList tab is open, or a panel
     section's +: New, or a menu with New and Add existing when the tab links
     records that exist. -->
<template>
  <Dropdown
    v-if="action === 'menu'"
    :options="menu"
    :align="compact ? 'end' : 'start'"
  >
    <Button
      v-if="compact"
      variant="ghost"
      icon="lucide-plus"
      :label="__('Add {0}', [label])"
    />
    <Button
      v-else
      :label="__('Add {0}', [label])"
      iconLeft="lucide-plus"
      iconRight="lucide-chevron-down"
    />
  </Dropdown>
  <Button
    v-else-if="action === 'new'"
    :label="__('New {0}', [label])"
    v-bind="compact ? COMPACT : { iconLeft: 'lucide-plus' }"
    @click="create"
  />
  <Button
    v-else-if="action === 'link'"
    :label="__('Add existing {0}', [label])"
    v-bind="compact ? COMPACT : { iconLeft: 'lucide-link' }"
    @click="showPicker = true"
  />
  <component
    :is="createDialog.component"
    v-if="createDialog.show && createDialog.component"
    v-model="createDialog.show"
    v-bind="createDialog.props"
    :defaults="createDialog.defaults"
  />
  <LinkExistingDialog
    v-if="action === 'menu' || action === 'link'"
    v-model:open="showPicker"
    :doctype="doctype"
    :fieldname="fieldname"
    :value="value"
    :label="label"
    @linked="emit('linked')"
  />
</template>

<script setup>
import LinkExistingDialog from '@/components/GenericRecord/LinkExistingDialog.vue'
import { useLinkedListCreate } from '@/data/linkedList'
import { getLinkedListAction } from '@/utils/pageExtensions'
import { Button, Dropdown } from 'frappe-ui'
import { computed, ref } from 'vue'

const props = defineProps({
  // the doctype listed, its Link field that points here, and this record's name
  doctype: { type: String, required: true },
  fieldname: { type: String, required: true },
  value: { type: String, required: true },
  // what one record is called in the buttons, in English; the doctype by default
  label: { type: String, default: '' },
  // offer to point a record that exists at this one
  addExisting: { type: Boolean, default: false },
  // the page's linked list for this tab, from useLinkedLists
  linkedList: { type: Object, required: true },
  // a ghost + icon button, as a side panel section's header has
  compact: { type: Boolean, default: false },
})

const COMPACT = { variant: 'ghost', icon: 'lucide-plus' }

const emit = defineEmits(['linked'])

const label = computed(() => __(props.label || props.doctype))
const action = computed(() =>
  getLinkedListAction(
    props.linkedList.resource.data?.permissions,
    props.addExisting,
  ),
)

// the linked doctype's list script `create`, else Quick Entry
const { create, dialog: createDialog } = useLinkedListCreate(
  props.doctype,
  props.linkedList,
)

const menu = computed(() => [
  {
    label: __('New {0}', [label.value]),
    icon: 'lucide-plus',
    onClick: create,
  },
  {
    label: __('Add existing {0}', [label.value]),
    icon: 'lucide-link',
    onClick: () => (showPicker.value = true),
  },
])

const showPicker = ref(false)
</script>
