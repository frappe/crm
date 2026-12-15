<!-- The right panel of a selected tab: its Label, and Remove tab (off for the last tab). Its ⋯ holds the tab menu. -->
<template>
  <div class="flex flex-col">
    <PanelHeader
      :title="tabLabel(tab)"
      :kind="__('Tab')"
      :menu="menu"
      @back="emit('back')"
    />
    <PropertyRow :label="__('Label')">
      <TextInput
        :modelValue="tab.label"
        size="md"
        class="w-full"
        :placeholder="__('Details')"
        @update:modelValue="(value) => emit('change', 'label', value, tab)"
      />
    </PropertyRow>
    <div class="-ml-2 mt-3">
      <Button
        variant="ghost"
        theme="red"
        icon-left="lucide-trash-2"
        :label="__('Remove tab')"
        :disabled="isOnly"
        :tooltip="isOnly ? __('A layout keeps at least one tab') : undefined"
        @click="emit('remove')"
      />
    </div>
  </div>
</template>

<script setup>
import { Button, TextInput } from 'frappe-ui'
import PanelHeader from './PanelHeader.vue'
import PropertyRow from './PropertyRow.vue'
import { tabLabel } from './tabMoves'

defineProps({
  tab: { type: Object, required: true },
  menu: { type: Array, required: true },
  /** The part has no other tab: Remove is off. */
  isOnly: { type: Boolean, default: false },
})
const emit = defineEmits(['back', 'change', 'remove'])
</script>
