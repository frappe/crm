<!-- The page header's actions while a linkedList tab is open: New, or a menu
     with New and Add existing when the tab links records that exist. -->
<template>
  <Dropdown v-if="canLink && canCreate" :options="menu">
    <Button
      :label="__('Add {0}', [label])"
      iconLeft="lucide-plus"
      iconRight="lucide-chevron-down"
    />
  </Dropdown>
  <Button
    v-else-if="canCreate"
    :label="__('New {0}', [label])"
    iconLeft="lucide-plus"
    @click="create"
  />
  <Button
    v-else-if="canLink"
    :label="__('Add existing {0}', [label])"
    iconLeft="lucide-link"
    @click="showPicker = true"
  />
  <component
    :is="createDialog.component"
    v-if="createDialog.show && createDialog.component"
    v-model="createDialog.show"
    v-bind="createDialog.props"
    :defaults="createDialog.defaults"
  />
  <Dialog v-model:open="showPicker" :title="__('Add existing {0}', [label])">
    <template #default>
      <Link
        v-model="picked"
        :doctype="doctype"
        :filters="{ [fieldname]: ['!=', value] }"
        :placeholder="__('Search {0}', [label])"
      />
    </template>
    <template #actions>
      <Button
        class="w-full"
        variant="solid"
        :label="__('Add')"
        :disabled="!picked"
        :loading="linking"
        @click="linkExisting"
      />
    </template>
  </Dialog>
</template>

<script setup>
import Link from '@/components/Controls/Link.vue'
import { useLinkedListCreate } from '@/data/linkedList'
import { Button, Dialog, Dropdown, call, toast } from 'frappe-ui'
import { computed, ref } from 'vue'

const props = defineProps({
  // the doctype listed, its Link field that points here, and this record's name
  doctype: { type: String, required: true },
  fieldname: { type: String, required: true },
  value: { type: String, required: true },
  // what one record is called in the buttons; the doctype by default
  label: { type: String, default: '' },
  // offer to point a record that exists at this one
  addExisting: { type: Boolean, default: false },
  // the page's linked list for this tab, from useLinkedLists
  linkedList: { type: Object, required: true },
})

const emit = defineEmits(['linked'])

const label = computed(() => __(props.label || props.doctype))
const permissions = computed(
  () => props.linkedList.resource.data?.permissions || {},
)
const canCreate = computed(() => Boolean(permissions.value.create))
const canLink = computed(() => props.addExisting && permissions.value.write)

// the linked doctype's list script `create`, else Quick Entry
const { create, dialog: createDialog } = useLinkedListCreate(
  props,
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
const picked = ref('')
const linking = ref(false)

async function linkExisting() {
  linking.value = true
  try {
    await call('frappe.client.set_value', {
      doctype: props.doctype,
      name: picked.value,
      fieldname: props.fieldname,
      value: props.value,
    })
  } catch (error) {
    toast.error(error.messages?.[0] || __('Could not add {0}', [picked.value]))
    return
  } finally {
    linking.value = false
  }
  toast.success(__('{0} added', [picked.value]))
  showPicker.value = false
  picked.value = ''
  props.linkedList.resource.reload()
  emit('linked')
}
</script>
