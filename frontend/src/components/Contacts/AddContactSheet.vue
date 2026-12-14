<!-- A phone's Add contact: a sheet that searches contacts, in the `groups` given, and ends in Create new contact. Shown with showComponentDialog. -->
<template>
  <SheetPicker
    v-model:open="open"
    doctype="Contact"
    :groups="groups"
    :filters="filters"
    :sheetTitle="__('Add contact')"
    canCreate
    :createLabel="__('Create new contact')"
    fullHeight
    @pick="(option) => option && emit('pick', option.value)"
    @create="
      (query, close) => {
        close()
        emit('create', query)
      }
    "
  >
    <template #target />
    <template #item-prefix="{ item }">
      <Avatar size="lg" :label="item.label" />
    </template>
  </SheetPicker>
</template>

<script setup>
import SheetPicker from '@/components/Controls/SheetPicker.vue'
import { Avatar } from 'frappe-ui'

defineProps({
  /** SheetPicker's sections, such as dealContactGroups. */
  groups: { type: Array, default: null },
  /** Filters on top of the groups', such as contacts to leave out. */
  filters: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['pick', 'create'])

const open = defineModel({ type: Boolean, default: false })
</script>
