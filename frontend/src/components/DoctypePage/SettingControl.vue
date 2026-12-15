<!-- One Settings row's control, by the row's `show` (settingsCatalogue.js): a switch, a field picker that takes the typing, the fields of Search by, the naming rule with its pattern, the sort field with its order, a record picker, a number or text. It reads and writes the page's settings draft. -->
<template>
  <Switch
    v-if="row.show === 'check'"
    :modelValue="Boolean(value)"
    :aria-label="__(row.label)"
    @update:modelValue="(on) => set(row.key, on ? 1 : 0)"
  />
  <div v-else-if="row.show === 'naming'" class="flex w-full gap-2">
    <Select
      :modelValue="draft.get('naming_rule') || null"
      :options="namingRules"
      :placeholder="__('Pick a rule')"
      :aria-label="__('Naming rule')"
      size="md"
      class="w-56 shrink-0"
      @update:modelValue="setNamingRule"
    />
    <TextInput
      :modelValue="draft.get('autoname')"
      :placeholder="getPatternPlaceholder(draft.get('naming_rule'))"
      :disabled="!hasPattern(draft.get('naming_rule'))"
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
      size="md"
      class="min-w-0 flex-1"
      @update:modelValue="(name) => set('sort_field', name || '')"
    />
    <Select
      :modelValue="draft.get('sort_order') || null"
      :options="sortOrders"
      :aria-label="__('Sort order')"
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
    size="md"
    class="w-full"
    @update:modelValue="(mode) => set(row.key, mode)"
  />
  <Combobox
    v-else-if="row.show === 'link'"
    :modelValue="value || null"
    :options="linkRecords"
    :loading="links.loading && !links.data"
    :placeholder="__(row.placeholder)"
    :aria-label="__(row.label)"
    size="md"
    class="w-full"
    @update:modelValue="(name) => set(row.key, name || '')"
  />
  <TextInput
    v-else-if="row.show === 'limit'"
    type="number"
    min="0"
    :modelValue="value"
    :aria-label="__(row.label)"
    size="md"
    class="w-24"
    @update:modelValue="
      (text) => set(row.key, Math.max(0, parseInt(text) || 0))
    "
  />
  <TextInput
    v-else
    :modelValue="value"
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
