<!-- The right panel of a selected column: an optional label, shown above the column, and Remove while the section has two or more. -->
<template>
  <div class="flex flex-col">
    <PanelHeader
      :title="column.label || __('Column {0}', [index + 1])"
      :kind="__('Column in {0}', [sectionLabel(section)])"
      :menu="menu"
      @back="emit('back')"
    />
    <PropertyRow :label="__('Label')">
      <TextInput
        v-model="column.label"
        size="md"
        class="w-full"
        :placeholder="__('None')"
      />
    </PropertyRow>
    <div v-if="section.columns.length > 1" class="-ml-2 mt-3">
      <Button
        variant="ghost"
        theme="red"
        icon-left="lucide-trash-2"
        :label="__('Remove column')"
        @click="emit('remove')"
      />
    </div>
  </div>
</template>

<script setup>
import { Button, TextInput } from 'frappe-ui'
import { computed } from 'vue'
import { sectionLabel } from './editorMenus'
import PanelHeader from './PanelHeader.vue'
import PropertyRow from './PropertyRow.vue'

const props = defineProps({
  section: { type: Object, required: true },
  index: { type: Number, required: true },
  menu: { type: Array, required: true },
})
const emit = defineEmits(['back', 'remove'])

const column = computed(() => props.section.columns[props.index])
</script>
