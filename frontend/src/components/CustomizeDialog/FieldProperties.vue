<!-- The right panel of a selected field: its everyday field-wide properties, kept as Customize Form keeps them (for every layout): Label, the type's setting, Visible, Required, Read-only, Default and Help text. In Design (the DocType page) it adds Fieldname (renamed on Save), Type with every type, and Delete in its title line. "All properties" at its end opens the rest (PropertiesDialog). -->
<template>
  <div class="flex flex-col">
    <PanelHeader
      :title="field.label || field.fieldname"
      :kind="typeName(field)"
      :menu="menu"
      @back="emit('back')"
    >
      <CustomFieldBadge :field="field" />
      <template v-if="deleteItem && !deleteItem.disabled" #actions>
        <Button
          variant="ghost"
          icon="lucide-trash-2"
          :tooltip="__('Delete field')"
          :aria-label="__('Delete field')"
          @click="deleteItem.onClick"
        />
      </template>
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
    <template v-if="isDesign && !field.is_new">
      <PropertyRow
        :label="__('Fieldname')"
        :tooltip="
          __(
            'Renames the column on Save. Reports, scripts and filters that name it must change, and other sites need a patch in the app.',
          )
        "
      >
        <TextInput
          :modelValue="field.new_fieldname || field.fieldname"
          size="md"
          class="w-full font-mono"
          :aria-label="__('Fieldname')"
          :disabled="!canChange"
          @update:modelValue="setFieldname"
        />
      </PropertyRow>
      <PropertyRow
        v-if="types.length > 1"
        :label="__('Type')"
        :tooltip="
          __(
            'Any type. A change that cannot keep the stored values is refused on Save.',
          )
        "
      >
        <Select
          v-bind="bind('fieldtype')"
          :options="types"
          size="md"
          class="w-full"
          :aria-label="__('Type')"
          :disabled="!canChange"
        />
      </PropertyRow>
    </template>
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
import { Button, Select, TextInput } from 'frappe-ui'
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
  /** The DocType page's Design mode: Fieldname renames, Type offers every type. */
  isDesign: { type: Boolean, default: false },
  /** Delete field, as the field's menu has it, for the title line's button; null for none. */
  deleteItem: { type: Object, default: null },
})
const emit = defineEmits(['back', 'change', 'allProperties'])

const bind = (key) => ({
  modelValue: props.field[key],
  'onUpdate:modelValue': (value) => emit('change', key, value, props.field),
})

// a new fieldname waits in the draft until Save; typing the old one back drops it
function setFieldname(text) {
  const next = text.trim()
  emit(
    'change',
    'new_fieldname',
    next === props.field.fieldname ? '' : next,
    props.field,
  )
}
const types = computed(() =>
  (props.field.allowed_fieldtypes || []).map((value) => ({
    label: __(value),
    value,
  })),
)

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
