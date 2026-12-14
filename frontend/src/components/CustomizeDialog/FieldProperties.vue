<!-- The right panel of a selected field: its field-wide properties, kept as Customize Form keeps them (for every layout). Type, fetch and permissions are the DocType page's. -->
<template>
  <div class="flex flex-col">
    <PanelHeader
      :title="field.label || field.fieldname"
      :kind="field.fieldtype"
      :menu="menu"
      @back="emit('back')"
    />
    <p v-if="!canChange" class="pb-2 text-p-base text-ink-gray-5">
      {{ __('Only a System Manager can change fields.') }}
    </p>
    <PropertyRow :label="__('Label')">
      <TextInput
        v-bind="bind('label')"
        size="md"
        class="w-full"
        :disabled="!canChange"
      />
    </PropertyRow>
    <PropertyRow :label="__('Required')">
      <Switch v-bind="bindSwitch('reqd')" :disabled="!canChange" />
    </PropertyRow>
    <PropertyRow :label="__('Read-only')">
      <Switch v-bind="bindSwitch('read_only')" :disabled="!canChange" />
    </PropertyRow>
    <PropertyRow :label="__('Default')">
      <TextInput
        v-bind="bind('default')"
        size="md"
        class="w-full"
        :placeholder="__('None')"
        :disabled="!canChange"
      />
    </PropertyRow>
    <PropertyRow :label="__('Help text')">
      <TextInput
        v-bind="bind('description')"
        size="md"
        class="w-full"
        :placeholder="__('Add help text')"
        :disabled="!canChange"
      />
    </PropertyRow>
    <div class="mt-2 flex h-10 items-center text-base-semibold text-ink-gray-9">
      {{ __('Conditions') }}
    </div>
    <PropertyRow
      v-for="condition in conditions"
      :key="condition.key"
      :label="condition.label"
    >
      <TextInput
        v-bind="bind(condition.key)"
        size="md"
        class="w-full font-mono"
        :placeholder="condition.placeholder"
        :disabled="!canChange"
      />
    </PropertyRow>
  </div>
</template>

<script setup>
import { Switch, TextInput } from 'frappe-ui'
import PanelHeader from './PanelHeader.vue'
import PropertyRow from './PropertyRow.vue'

const props = defineProps({
  /** The field's properties; a change goes out as `change` (key, value). */
  field: { type: Object, required: true },
  /** The field's menu, as its right-click shows it. */
  menu: { type: Array, required: true },
  canChange: { type: Boolean, default: false },
})
const emit = defineEmits(['back', 'change'])

const bind = (key) => ({
  modelValue: props.field[key],
  'onUpdate:modelValue': (value) => emit('change', key, value),
})
const bindSwitch = (key) => ({
  modelValue: Boolean(props.field[key]),
  'onUpdate:modelValue': (value) => emit('change', key, value ? 1 : 0),
})

// Frappe's own condition text, such as eval:doc.status == "Won"
const conditions = [
  { key: 'depends_on', label: __('Visible if'), placeholder: __('Always') },
  {
    key: 'mandatory_depends_on',
    label: __('Required if'),
    placeholder: __('Never'),
  },
  {
    key: 'read_only_depends_on',
    label: __('Read-only if'),
    placeholder: __('Never'),
  },
]
</script>
