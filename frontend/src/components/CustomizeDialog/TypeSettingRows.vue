<!-- A field type's own setting rows, right under Label (typeSettings.js): a table, a field of this doctype, content, options, a choice, File filters or text. A `must` row's label has a red star; once Save stopped at the field, the needed row says why under its control. A standard field's options are locked but for the types Customize Form lets change. -->
<template>
  <PropertyRow
    v-for="row in rows"
    :key="row.id"
    :label="row.label"
    :tooltip="row.tooltip"
    :required="row.need === 'must'"
    :top="isTall(row)"
    :changed="row.key in changes"
  >
    <!-- a one-line control over an error keeps its line's place -->
    <div
      class="flex min-w-0 flex-1 flex-col"
      :class="isTall(row) && !isList(row) && 'pt-1'"
    >
      <LinkTargetInput
        v-if="row.kind === 'table'"
        :modelValue="row.value"
        :tables="row.hasLinkField ? 'withLinkField' : 'all'"
        :placeholder="row.hint"
        :disabled="isDisabled(row)"
        @update:modelValue="(value) => change(row, value)"
      />
      <Combobox
        v-else-if="row.kind === 'field'"
        :modelValue="row.value || (row.need ? '' : EMPTY)"
        :options="getFieldOptions(row)"
        size="md"
        class="w-full"
        openOnFocus
        :placeholder="row.placeholder ?? row.hint"
        :emptyText="__('No field fits')"
        :disabled="isDisabled(row)"
        @update:modelValue="
          (value) => change(row, value === EMPTY ? '' : value || '')
        "
      />
      <div v-else-if="row.kind === 'area'" class="py-1">
        <Textarea
          :modelValue="row.value"
          size="md"
          class="w-full"
          :rows="4"
          :placeholder="row.placeholder"
          :disabled="isDisabled(row)"
          @update:modelValue="(value) => change(row, value)"
        />
      </div>
      <OptionRows
        v-else-if="row.kind === 'options'"
        :modelValue="getOptionRows(row.value)"
        :disabled="isDisabled(row)"
        @update:modelValue="(options) => change(row, options.join('\n'))"
      />
      <Select
        v-else-if="row.kind === 'select'"
        :modelValue="String(row.value || row.emptyValue || '')"
        :options="row.options"
        size="md"
        class="w-full"
        :disabled="isDisabled(row)"
        @update:modelValue="(value) => change(row, value)"
      />
      <LinkFiltersControl
        v-else-if="row.kind === 'filters'"
        :field="field"
        :doctype="row.doctype"
        :title="row.label"
        :disabled="isDisabled(row)"
        @change="(key, value) => change(row, value)"
      />
      <TextInput
        v-else
        :modelValue="row.value"
        size="md"
        class="w-full"
        :placeholder="row.placeholder"
        :disabled="isDisabled(row)"
        @update:modelValue="(value) => change(row, value)"
      />
      <span
        v-if="error && row.need"
        class="pb-2 pt-0.5 text-p-sm text-ink-red-5"
      >
        {{ error }}
      </span>
    </div>
  </PropertyRow>
</template>

<script setup>
import { Combobox, Select, Textarea, TextInput } from 'frappe-ui'
import { computed } from 'vue'
import LinkFiltersControl from './LinkFiltersControl.vue'
import LinkTargetInput from './LinkTargetInput.vue'
import { getOptionRows } from './moreProperties'
import OptionRows from './OptionRows.vue'
import PropertyRow from './PropertyRow.vue'
import { EMPTY } from './conditionPresets'
import { getFieldChoices, getTypeSettings } from './typeSettings'

const props = defineProps({
  /** The field as the dialog's state holds it; a change goes out as `change` (key, value). */
  field: { type: Object, required: true },
  /** The doctype's fields by fieldname: what a field row can choose. */
  fields: { type: Object, required: true },
  canChange: { type: Boolean, default: false },
  /** Why Save stopped at this field, said under its needed row. */
  error: { type: String, default: '' },
  /** The field's changed, not saved properties: their rows get a dot. */
  changes: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['change'])

const rows = computed(() => getTypeSettings(props.field))

const isList = (row) => ['area', 'options'].includes(row.kind)
const isTall = (row) =>
  isList(row) || (Boolean(props.error) && Boolean(row.need))
// an optional field row starts with its empty choice: "Site currency", "None"
const getFieldOptions = (row) => [
  ...(row.need ? [] : [{ label: row.placeholder, value: EMPTY }]),
  ...getFieldChoices(props.fields, row),
]
const isDisabled = (row) => !props.canChange || row.isLocked

function change(row, shown) {
  emit('change', row.key, row.toValue(shown, props.field))
}
</script>
