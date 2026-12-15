<!-- A field type's own setting rows, under Label in the panel and in the All properties dialog: a new Select's options and Starts empty, a new Link's Links to, else TypeSettingRows (typeSettings.js). Once Save stopped at the field, the needed row says why. -->
<template>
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
    v-else-if="field.is_new && field.fieldtype === 'Link'"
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
    :changes="changes"
    @change="(key, value) => emit('change', key, value)"
  />
</template>

<script setup>
import { Switch } from 'frappe-ui'
import LinkTargetInput from './LinkTargetInput.vue'
import OptionRows from './OptionRows.vue'
import PropertyRow from './PropertyRow.vue'
import TypeSettingRows from './TypeSettingRows.vue'

const props = defineProps({
  /** The field as the dialog's state holds it; a change goes out as `change` (key, value). */
  field: { type: Object, required: true },
  /** The doctype's fields by fieldname: what a field row can choose. */
  fields: { type: Object, required: true },
  canChange: { type: Boolean, default: false },
  /** Why Save stopped at this field, said under its needed row. */
  error: { type: String, default: '' },
  /** The field's changed, not saved properties (fieldChanges): their rows get a dot. */
  changes: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['change'])

const bind = (key) => ({
  modelValue: props.field[key],
  'onUpdate:modelValue': (value) => emit('change', key, value),
})
</script>
