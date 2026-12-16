<!-- The right panel of a selected section: Label, Columns (a form part) or Starts collapsed (Side panel), Visible (Always, Never or a condition), and Remove. -->
<template>
  <div class="flex flex-col">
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
        @update:modelValue="(value) => emit('change', 'label', value, section)"
      />
    </PropertyRow>
    <PropertyRow v-if="isForm" :label="__('Columns')">
      <TabButtons
        :modelValue="section.columns.length"
        :options="counts"
        @update:modelValue="(count) => emit('columns', count)"
      />
    </PropertyRow>
    <PropertyRow v-else :label="__('Starts collapsed')">
      <Switch
        :modelValue="Boolean(section.collapsed)"
        @update:modelValue="
          (value) => emit('change', 'collapsed', value, section)
        "
      />
    </PropertyRow>
    <PropertyRow :label="visibleKind.title">
      <ConditionControl
        :field="section"
        :kind="visibleKind"
        :subject="sectionLabel(section)"
        :fields="fields"
        :statusValues="statusValues"
        @change="(key, value) => emit('change', key, value, section)"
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
import ConditionControl from './ConditionControl.vue'
import { getSectionVisibleKind, getStatusField } from './conditionPresets'
import { useStatusValues } from './conditionValues'
import { sectionLabel } from './editorMenus'
import PanelHeader from './PanelHeader.vue'
import PropertyRow from './PropertyRow.vue'

const props = defineProps({
  section: { type: Object, required: true },
  menu: { type: Array, required: true },
  /** The doctype's fields by fieldname: what the Visible condition can name. */
  fields: { type: Object, required: true },
  isForm: { type: Boolean, default: true },
})
const emit = defineEmits(['back', 'change', 'columns', 'remove'])

const visibleKind = getSectionVisibleKind()
const statusValues = useStatusValues(() => getStatusField(props.fields))

const counts = [1, 2, 3].map((count) => ({
  label: String(count),
  value: count,
}))
</script>
