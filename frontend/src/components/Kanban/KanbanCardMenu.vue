<!-- A kanban card's ⋯: the record dialog's actions (composables/recordActions), a sheet
     on a phone. The record loads when the ⋯ is first hovered, focused or opened. -->
<template>
  <DropdownSheet
    :options="[...menu, ...groups]"
    :title="title"
    align="end"
    @update:open="(open) => open && (isRequested = true)"
  >
    <Button
      variant="ghost"
      icon="lucide-ellipsis"
      :size="isPhone ? 'sm' : 'md'"
      :aria-label="__('More actions')"
      @pointerenter="isRequested = true"
      @focus="isRequested = true"
    />
  </DropdownSheet>
  <RecordActionsLoader
    v-if="isRequested"
    :doctype="doctype"
    :name="name"
    @update="(options) => (loaded = options)"
  />
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import RecordActionsLoader from '@/components/Modals/RecordActionsLoader'
import { isPhone } from '@/composables/phone'
import { computed, ref } from 'vue'

defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  // the phone sheet's title
  title: { type: String, default: '' },
  // option groups after the record's actions, such as a phone card's Move to
  groups: { type: Array, default: () => [] },
})

const isRequested = ref(false)
const loaded = ref(null)
const menu = computed(
  () =>
    loaded.value || [
      {
        group: '',
        hideLabel: true,
        options: [{ label: __('Loading…'), disabled: true }],
      },
    ],
)
</script>
