<!-- The right panel of a selected field: its everyday field-wide properties, kept as Customize Form keeps them (for every layout): Label, the type's setting, Visible, Required, Read-only, Default and Help text. "All properties" at its end opens the rest (PropertiesDialog). -->
<template>
  <div class="flex flex-col">
    <PanelHeader
      :title="field.label || field.fieldname"
      :kind="typeName(field)"
      :menu="menu"
      @back="emit('back')"
    >
      <CustomFieldBadge :field="field" />
    </PanelHeader>
    <p v-if="!canChange" class="pb-2 text-p-base text-ink-gray-5">
      {{ __('Only a System Manager can change fields.') }}
    </p>
    <PropertyRow ref="labelRow" :label="__('Label')">
      <TextInput
        v-bind="bind('label')"
        size="md"
        class="w-full"
        :disabled="!canChange"
      />
    </PropertyRow>
    <FieldSettingRows
      :field="field"
      :fields="fields"
      :canChange="canChange"
      :error="error"
      @change="(key, value) => emit('change', key, value, field)"
    />
    <PropertyRow
      v-for="kind in conditionKinds"
      :key="kind.key"
      :label="kind.title"
    >
      <ConditionControl
        :field="field"
        :kind="kind"
        :fields="fields"
        :statusValues="statusValues"
        :disabled="!canChange"
        @change="(key, value) => emit('change', key, value, field)"
      />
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
    <div class="-ml-2 mt-2 flex h-10 items-center">
      <Button
        variant="ghost"
        icon-left="lucide-sliders-horizontal"
        :label="__('All properties')"
        @click="emit('allProperties')"
      />
    </div>
  </div>
</template>

<script setup>
import { Button, TextInput } from 'frappe-ui'
import { computed, nextTick, onMounted, useTemplateRef } from 'vue'
import ConditionControl from './ConditionControl.vue'
import { getConditionKinds, getStatusField } from './conditionPresets'
import { useStatusValues } from './conditionValues'
import CustomFieldBadge from './CustomFieldBadge.vue'
import { typeName } from './fieldTypes'
import { getMissingError, getMissingSetting } from './typeSettings'
import FieldSettingRows from './FieldSettingRows.vue'
import PanelHeader from './PanelHeader.vue'
import PropertyRow from './PropertyRow.vue'

const props = defineProps({
  /** The field's properties; a change goes out as `change` (key, value, field). */
  field: { type: Object, required: true },
  /** The field's menu, as its right-click shows it. */
  menu: { type: Array, required: true },
  /** The doctype's fields by fieldname: what a condition can name. */
  fields: { type: Object, required: true },
  canChange: { type: Boolean, default: false },
  /** A field just made from a type: its Label takes the focus, text selected. */
  focusLabel: { type: Boolean, default: false },
  /** Save stopped at this field: the setting it misses says why. */
  isSaveStopped: { type: Boolean, default: false },
})
const emit = defineEmits(['back', 'change', 'allProperties'])

const bind = (key) => ({
  modelValue: props.field[key],
  'onUpdate:modelValue': (value) => emit('change', key, value, props.field),
})

const labelRow = useTemplateRef('labelRow')
onMounted(async () => {
  if (!props.focusLabel) return
  await nextTick()
  const input = labelRow.value?.$el.querySelector('input')
  input?.focus()
  input?.select()
})

const error = computed(() =>
  props.isSaveStopped && getMissingSetting(props.field)
    ? getMissingError(props.field)
    : '',
)

// Visible, Required and Read-only: Frappe's own condition text and switches
const conditionKinds = getConditionKinds()
const statusValues = useStatusValues(() => getStatusField(props.fields))
</script>
