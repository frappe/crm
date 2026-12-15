<!-- One Settings row's control, by the row's `show` (settingsCatalogue.js): a switch (on when the property is off for an `inverted` row), a choice of the row's `options`, a field picker that takes the typing, the fields of a search, the naming rule with its pattern (a field picker for By fieldname, nothing for a rule without one), the sort field with its order, a record picker, a number with its unit, or text. It reads and writes the page's settings draft; `disabled` draws it for reading only. -->
<template>
  <Switch
    v-if="row.show === 'check'"
    :modelValue="Boolean(value) !== Boolean(row.inverted)"
    :disabled="disabled"
    :aria-label="__(row.label)"
    @update:modelValue="
      (on) => set(row.key, on !== Boolean(row.inverted) ? 1 : 0)
    "
  />
  <div v-else-if="row.show === 'naming'" class="flex w-full gap-2">
    <Select
      :modelValue="draft.get('naming_rule') || null"
      :options="namingRules"
      :placeholder="__('Pick a rule')"
      :aria-label="__('Naming rule')"
      :disabled="disabled"
      size="md"
      class="w-52 shrink-0"
      @update:modelValue="setNamingRule"
    />
    <Combobox
      v-if="draft.get('naming_rule') === 'By fieldname'"
      :modelValue="draft.get('autoname')?.replace(/^field:/, '') || null"
      :options="fields"
      :placeholder="__('Pick a field')"
      :aria-label="__('Name field')"
      :disabled="disabled"
      size="md"
      class="min-w-0 flex-1"
      @update:modelValue="
        (name) => set('autoname', name ? `field:${name}` : '')
      "
    />
    <TextInput
      v-else-if="hasPattern(draft.get('naming_rule'))"
      :modelValue="draft.get('autoname')"
      :placeholder="getPatternPlaceholder(draft.get('naming_rule'))"
      :disabled="disabled"
      :aria-label="__('Name pattern')"
      size="md"
      class="min-w-0 flex-1"
      @update:modelValue="(text) => set('autoname', text)"
    />
  </div>
  <div v-else-if="row.show === 'sort'" class="flex w-full gap-2">
    <Combobox
      :modelValue="draft.get('sort_field') || null"
      :options="sortFields"
      :placeholder="__('Pick a field')"
      :aria-label="__('Sort field')"
      :disabled="disabled"
      size="md"
      class="min-w-0 flex-1"
      @update:modelValue="(name) => set('sort_field', name || '')"
    />
    <Select
      :modelValue="draft.get('sort_order') || null"
      :options="sortOrders"
      :aria-label="__('Sort order')"
      :disabled="disabled"
      size="md"
      class="w-36 shrink-0"
      @update:modelValue="(order) => set('sort_order', order)"
    />
  </div>
  <Combobox
    v-else-if="row.show === 'field'"
    :modelValue="value || null"
    :options="fieldOptions"
    :placeholder="__('Pick a field')"
    :aria-label="__(row.label)"
    :disabled="disabled"
    size="md"
    class="w-full"
    @update:modelValue="(name) => set(row.key, name || '')"
  />
  <!-- the picker's root holds its trigger at content width -->
  <div v-else-if="row.show === 'fields'" class="w-full [&>*]:w-full">
    <MultiSelect
      :modelValue="splitFields(value)"
      :options="fieldOptions"
      :placeholder="__('Pick fields')"
      :aria-label="__(row.label)"
      :disabled="disabled"
      size="md"
      class="w-full"
      @update:modelValue="(names) => set(row.key, joinFields(names))"
    />
  </div>
  <Select
    v-else-if="row.show === 'linkMode'"
    :modelValue="value || null"
    :options="linkModes"
    :aria-label="__(row.label)"
    :disabled="disabled"
    size="md"
    class="w-full"
    @update:modelValue="(mode) => set(row.key, mode)"
  />
  <Select
    v-else-if="row.show === 'select'"
    :modelValue="value || null"
    :options="
      row.options.map((option) => ({ label: __(option), value: option }))
    "
    :placeholder="row.placeholder && __(row.placeholder)"
    :aria-label="__(row.label)"
    :disabled="disabled"
    size="md"
    class="w-full"
    @update:modelValue="(option) => set(row.key, option || '')"
  />
  <Combobox
    v-else-if="row.show === 'link'"
    :modelValue="value || null"
    :options="linkRecords"
    :loading="links.loading && !links.data"
    :placeholder="__(row.placeholder)"
    :aria-label="__(row.label)"
    :disabled="disabled"
    size="md"
    class="w-full"
    @update:modelValue="(name) => set(row.key, name || '')"
  />
  <div v-else-if="row.show === 'limit'" class="flex w-full items-center gap-2">
    <TextInput
      type="number"
      min="0"
      :modelValue="value"
      :disabled="disabled"
      :aria-label="__(row.label)"
      size="md"
      class="w-20 shrink-0"
      @update:modelValue="
        (text) => set(row.key, Math.max(0, parseInt(text) || 0))
      "
    />
    <span class="min-w-0 truncate text-base text-ink-gray-6">
      {{ __(row.unit) }}
    </span>
  </div>
  <TextInput
    v-else
    :modelValue="value"
    :placeholder="row.placeholder && __(row.placeholder)"
    :disabled="disabled"
    :aria-label="__(row.label)"
    size="md"
    class="w-full"
    @update:modelValue="(text) => set(row.key, text)"
  />
</template>

<script setup>
import { Combobox, MultiSelect, Select, Switch, TextInput } from 'frappe-ui'
import { computed } from 'vue'
import { LINK_MODES, SORT_ORDERS, STANDARD_FIELDS } from './settingsCatalogue'
import {
  getLinkOptions,
  getNamingChange,
  getNamingRules,
  getPatternPlaceholder,
  hasPattern,
  joinFields,
  splitFields,
} from './settingValues'

const props = defineProps({
  /** The row, from settingsCatalogue.js. */
  row: { type: Object, required: true },
  /** The page's settings draft (settingsDraft.js). */
  draft: { type: Object, required: true },
  /** get_doctype_page's answer. */
  page: { type: Object, required: true },
  /** The doctype's fields that hold a value, `[{ label, value: fieldname, fieldtype }]`. */
  fields: { type: Array, default: () => [] },
  /** Draw the value for reading only. */
  disabled: { type: Boolean, default: false },
})

const value = computed(() => props.draft.get(props.row.key))
const set = (key, next) => props.draft.set(key, next)

const options = (labels) =>
  Object.entries(labels).map(([key, label]) => ({
    label: __(label),
    value: key,
  }))
const linkModes = options(LINK_MODES)
const sortOrders = options(SORT_ORDERS)

const fieldOptions = computed(() =>
  props.fields.filter(
    (field) =>
      !props.row.fieldtypes || props.row.fieldtypes.includes(field.fieldtype),
  ),
)
// a list sorts by a field, or by one every record has
const sortFields = computed(() => [
  ...props.fields,
  ...options(STANDARD_FIELDS).filter((field) => field.value !== 'name'),
])

const namingRules = computed(() =>
  getNamingRules(props.page.standing, props.draft.get('naming_rule')).map(
    (rule) => ({ label: __(rule), value: rule }),
  ),
)
function setNamingRule(rule) {
  for (const [key, next] of Object.entries(getNamingChange(rule)))
    set(key, next)
}

const links = props.row.target
  ? getLinkOptions(props.row.target, props.page.doctype)
  : null
const linkRecords = computed(() =>
  (links?.data || []).map((name) => ({ label: name, value: name })),
)
</script>
