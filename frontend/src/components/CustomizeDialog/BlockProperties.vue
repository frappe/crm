<!-- The right panel of a selected Inbox Panel built-in block: only Visible, Always or Never. A block has no name, columns or condition to edit, and cannot be removed. -->
<template>
  <div class="flex flex-col">
    <PanelHeader
      :title="sectionLabel(section)"
      :kind="__('Built-in block')"
      :menu="menu"
      @back="emit('back')"
    />
    <PropertyRow :label="__('Visible')">
      <TabButtons
        :modelValue="section.hidden ? 'never' : 'always'"
        :options="options"
        @update:modelValue="
          (value) => emit('change', 'hidden', value === 'never', section)
        "
      />
    </PropertyRow>
  </div>
</template>

<script setup>
import { TabButtons } from 'frappe-ui'
import { sectionLabel } from './editorMenus'
import PanelHeader from './PanelHeader.vue'
import PropertyRow from './PropertyRow.vue'

defineProps({
  /** `{ name, label, block: true, hidden }`. */
  section: { type: Object, required: true },
  menu: { type: Array, required: true },
})
const emit = defineEmits(['back', 'change'])

const options = [
  { label: __('Always'), value: 'always' },
  { label: __('Never'), value: 'never' },
]
</script>
