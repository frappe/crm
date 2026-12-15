<!-- The right panel of a selected field: its field-wide properties, kept as Customize Form keeps them (for every layout), and a folded "More" group with the ones that fit its type (MoreProperties). -->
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
    <!-- the type's own setting (typeSettings.js); a new Select's and Link's are here, an existing Select's options in More -->
    <template v-if="field.is_new && field.fieldtype === 'Select'">
      <PropertyRow :label="__('Options')" top>
        <div class="flex min-w-0 flex-1 flex-col">
          <OptionRows v-bind="bind('optionRows')" />
          <span v-if="error" class="pb-2 pt-0.5 text-p-sm text-ink-red-5">
            {{ error }}
          </span>
        </div>
      </PropertyRow>
      <PropertyRow :label="__('Starts empty')">
        <Switch v-bind="bind('startsEmpty')" />
      </PropertyRow>
    </template>
    <PropertyRow
      v-if="field.is_new && field.fieldtype === 'Link'"
      :label="__('Links to')"
      :top="Boolean(error)"
      required
    >
      <div class="flex min-w-0 flex-1 flex-col" :class="error && 'pt-1'">
        <LinkTargetInput v-bind="bind('linksTo')" />
        <span v-if="error" class="pb-2 pt-0.5 text-p-sm text-ink-red-5">
          {{ error }}
        </span>
      </div>
    </PropertyRow>
    <TypeSettingRows
      v-else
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
    <MoreProperties
      v-model:open="isMoreOpen"
      :field="field"
      :canChange="canChange"
      :part="part"
      @change="(key, value) => emit('change', key, value, field)"
    />
  </div>
</template>

<script setup>
import { Switch, TextInput } from 'frappe-ui'
import { computed, nextTick, onMounted, useTemplateRef } from 'vue'
import ConditionControl from './ConditionControl.vue'
import { getConditionKinds, getStatusField } from './conditionPresets'
import { useStatusValues } from './conditionValues'
import CustomFieldBadge from './CustomFieldBadge.vue'
import { typeName } from './fieldTypes'
import { getMissingError, getMissingSetting } from './typeSettings'
import TypeSettingRows from './TypeSettingRows.vue'
import LinkTargetInput from './LinkTargetInput.vue'
import MoreProperties from './MoreProperties.vue'
import OptionRows from './OptionRows.vue'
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
  /** `{ isRow, isSubmittable }`: what the More group offers for this part. */
  part: { type: Object, default: () => ({}) },
  /** A field just made from a type: its Label takes the focus, text selected. */
  focusLabel: { type: Boolean, default: false },
  /** Save stopped at this field: the setting it misses says why. */
  isSaveStopped: { type: Boolean, default: false },
})
const emit = defineEmits(['back', 'change'])
/** The More group is open; the dialog keeps it from one field to the next. */
const isMoreOpen = defineModel('moreOpen', { type: Boolean, default: false })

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
