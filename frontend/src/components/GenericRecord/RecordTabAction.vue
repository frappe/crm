<!-- The open tab's `action` at the end of its tab bar: a button, or a `+ X ⌄` menu of its `items`; a linkedList tab's New and Add existing. A phone draws a + that runs the one action or lists several in a sheet. -->
<template>
  <LinkedListActions
    v-if="tab.linkedList"
    :key="`${tab.value}:${tab.linkedList.doctype}:${tab.linkedList.fieldname}`"
    :doctype="tab.linkedList.doctype"
    :fieldname="tab.linkedList.fieldname"
    :label="tab.linkedList.label"
    :addExisting="canAddExisting(tab.linkedList)"
    :value="name"
    :linkedList="linkedList"
    @linked="emit('linked')"
  />
  <DropdownSheet
    v-else-if="items.length"
    :options="items"
    :title="__(action.label)"
    align="end"
  >
    <Button
      :label="__(action.label)"
      v-bind="
        isPhone
          ? TAB_ACTION_BUTTON
          : { iconLeft: 'lucide-plus', iconRight: 'lucide-chevron-down' }
      "
    />
  </DropdownSheet>
  <Button
    v-else-if="action?.label"
    :label="__(action.label)"
    v-bind="isPhone ? TAB_ACTION_BUTTON : { iconLeft: 'lucide-plus' }"
    @click="emit('run', action)"
  />
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import LinkedListActions from '@/components/GenericRecord/LinkedListActions.vue'
import { isPhone } from '@/composables/phone'
import { canAddExisting } from '@/utils/pageExtensions'
import { TAB_ACTION_BUTTON } from '@/utils/recordPagePhone'
import { computed } from 'vue'

const props = defineProps({
  /** The open tab, with its `action`: `{ label, icon, run }` or `{ label, items }`. */
  tab: { type: Object, required: true },
  /** The record's name, which a linkedList tab's new record links to. */
  name: { type: String, required: true },
  /** A linkedList tab's list, from useLinkedLists. */
  linkedList: { type: Object, default: null },
})

const emit = defineEmits(['run', 'linked'])

const action = computed(() => props.tab.action)
const items = computed(() =>
  (action.value?.items || []).filter(Boolean).map((item) => ({
    label: __(item.label),
    icon: item.icon,
    onClick: () => emit('run', item),
  })),
)
</script>
