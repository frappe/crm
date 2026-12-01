<!-- The page header's actions while a linkedList tab is open: New, or a menu
     with New and Add existing when the tab links records that exist. -->
<template>
  <Dropdown v-if="action === 'menu'" :options="menu">
    <Button
      :label="__('Add {0}', [label])"
      iconLeft="lucide-plus"
      iconRight="lucide-chevron-down"
    />
  </Dropdown>
  <Button
    v-else-if="action === 'new'"
    :label="__('New {0}', [label])"
    iconLeft="lucide-plus"
    @click="create"
  />
  <Button
    v-else-if="action === 'link'"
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
      <div class="flex flex-col gap-3">
        <Link
          v-model="picked"
          :doctype="doctype"
          :filters="{ [fieldname]: ['!=', value] }"
          :placeholder="__('Search {0}', [label])"
        />
        <p v-if="linkedElsewhere" class="text-p-sm text-ink-amber-6">
          {{
            __('{0} is linked to {1}. Adding it here moves it from {1}.', [
              picked,
              linkedElsewhere,
            ])
          }}
        </p>
      </div>
    </template>
    <template #actions>
      <Button
        class="w-full"
        variant="solid"
        :label="linkedElsewhere ? __('Move here') : __('Add')"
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
import { getLinkedListAction } from '@/utils/pageExtensions'
import { Button, Dialog, Dropdown, call, toast } from 'frappe-ui'
import { computed, ref, watch } from 'vue'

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
})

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
// what the picked record links to now, when that is another record
const linkedElsewhere = ref('')
const linking = ref(false)

watch(showPicker, (open) => open || (picked.value = ''))
watch(picked, async (name) => {
  linkedElsewhere.value = ''
  if (!name) return
  const current = await call('frappe.client.get_value', {
    doctype: props.doctype,
    filters: name,
    fieldname: props.fieldname,
  }).catch(() => null)
  // a later pick may have replaced this one while the call ran
  if (picked.value !== name) return
  const linkedTo = current?.[props.fieldname]
  linkedElsewhere.value = linkedTo && linkedTo !== props.value ? linkedTo : ''
})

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
  // the page reloads its linked lists, this one too
  emit('linked')
}
</script>
