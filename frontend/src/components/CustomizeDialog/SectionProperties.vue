<!-- The right panel of a selected section: Label, Columns (Details) or Starts collapsed (Side panel), and Remove. -->
<template>
  <div ref="root" class="flex flex-col">
    <PanelHeader
      :title="sectionLabel(section)"
      :kind="__('Section')"
      :menu="menu"
      @back="emit('back')"
    />
    <PropertyRow :label="__('Label')">
      <TextInput
        :modelValue="section.label"
        size="md"
        class="w-full"
        :placeholder="__('No label')"
        @update:modelValue="(value) => emit('change', 'label', value)"
      />
    </PropertyRow>
    <PropertyRow v-if="isDetails" :label="__('Columns')">
      <TabButtons
        :modelValue="section.columns.length"
        :options="counts"
        @update:modelValue="(count) => emit('columns', count)"
      />
    </PropertyRow>
    <PropertyRow v-else :label="__('Starts collapsed')">
      <Switch
        :modelValue="Boolean(section.collapsed)"
        @update:modelValue="(value) => emit('change', 'collapsed', value)"
      />
    </PropertyRow>
    <div class="-ml-2 mt-3">
      <Button
        variant="ghost"
        theme="red"
        icon-left="lucide-trash-2"
        :label="__('Remove section')"
        @click="emit('remove')"
      />
    </div>
  </div>
</template>

<script setup>
import { Button, Switch, TabButtons, TextInput } from 'frappe-ui'
import { nextTick, onMounted, ref, watch } from 'vue'
import { sectionLabel } from './editorMenus'
import PanelHeader from './PanelHeader.vue'
import PropertyRow from './PropertyRow.vue'

const props = defineProps({
  section: { type: Object, required: true },
  menu: { type: Array, required: true },
  isDetails: { type: Boolean, default: true },
  /** Rename and a new section put the cursor in Label. */
  focusLabel: { type: Boolean, default: false },
})
const emit = defineEmits(['back', 'change', 'columns', 'remove'])

const counts = [1, 2, 3].map((count) => ({
  label: String(count),
  value: count,
}))

const root = ref(null)
async function focus() {
  if (!props.focusLabel) return
  await nextTick()
  // a menu that closes hands focus back to its button: take it after that
  setTimeout(() => {
    const input = root.value?.querySelector('input')
    input?.focus()
    input?.select()
  }, 50)
}
onMounted(focus)
watch(() => [props.section, props.focusLabel], focus)
</script>
