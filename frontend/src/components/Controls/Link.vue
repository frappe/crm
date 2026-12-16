<template>
  <!-- the caller's @create reaches SheetPicker's create event through attrs -->
  <SheetPicker
    v-if="usesSheet"
    :model-value="value"
    :doctype="doctype"
    :filters="filters"
    :link-query="query"
    :label="attrs.label ? __(attrs.label) : ''"
    :placeholder="attrs.placeholder"
    :sheet-title="sheetTitle"
    :required="required"
    :disabled="attrs.disabled"
    :can-create="Boolean(attrs.onCreate)"
    @update:model-value="pickFromSheet"
  >
    <template v-if="$slots.target" #target="slotProps">
      <slot name="target" v-bind="slotProps" />
    </template>
    <template #prefix>
      <slot name="prefix" />
    </template>
  </SheetPicker>
  <div v-else class="-mx-[2px] space-y-1.5 px-[2px]">
    <label
      v-if="attrs.label"
      class="block"
      :class="labelClasses"
      :for="controlId"
    >
      {{ __(attrs.label) }}
      <template v-if="required">
        <span class="select-none text-ink-red-5" aria-hidden="true">*</span>
        <span class="sr-only">{{ __('(required)') }}</span>
      </template>
    </label>
    <Autocomplete
      ref="autocomplete"
      :button-id="controlId"
      v-model="value"
      :options="autocompleteOptions"
      :size="attrs.size || 'sm'"
      :variant="props.variant"
      :placeholder="attrs.placeholder"
      :disabled="attrs.disabled"
      :placement="attrs.placement"
      :filterable="false"
    >
      <template #target="{ open, togglePopover }">
        <slot name="target" v-bind="{ open, togglePopover }" />
      </template>

      <template #prefix>
        <slot name="prefix" />
      </template>

      <template #item-prefix="{ active, selected, option }">
        <slot name="item-prefix" v-bind="{ active, selected, option }" />
      </template>

      <template #item-label="{ active, selected, option }">
        <slot name="item-label" v-bind="{ active, selected, option }">
          <div v-if="option.description" class="flex flex-col gap-1">
            <div class="flex-1 font-semibold truncate text-ink-gray-7">
              {{ option.label }}
            </div>
            <div class="flex-1 text-sm truncate text-ink-gray-5">
              {{ option.description }}
            </div>
          </div>
          <div v-else class="flex-1 truncate text-ink-gray-7">
            {{ option.label }}
          </div>
        </slot>
      </template>

      <template #footer="{ value: v, close }">
        <div v-if="attrs.onCreate">
          <Button
            variant="ghost"
            class="w-full !justify-start"
            :label="__('Create New')"
            iconLeft="lucide-plus"
            @click="() => attrs.onCreate(v, close)"
          />
        </div>
        <div>
          <Button
            variant="ghost"
            class="w-full !justify-start"
            :label="__('Clear')"
            iconLeft="lucide-x"
            @click="() => clearValue(close)"
          />
        </div>
      </template>
    </Autocomplete>
  </div>
</template>

<script setup>
import Autocomplete from '@/components/frappe-ui/Autocomplete.vue'
import SheetPicker from '@/components/Controls/SheetPicker.vue'
import { usePhonePickers } from '@/composables/phone'
import { getRecordTitle } from '@/data/linkTitles'
import { isTranslatable } from '@/utils'
import { watchDebounced } from '@vueuse/core'
import { createResource } from 'frappe-ui'
import { useAttrs, computed, ref, useId } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  filters: { type: [Array, Object, String], default: () => [] },
  /** A whitelisted link query to search with instead of the doctype's own search. */
  query: { type: String, default: '' },
  modelValue: { type: String, default: '' },
  hideMe: { type: Boolean, default: false },
  variant: { type: String, default: 'subtle' },
  required: { type: Boolean, default: false },
  /**
   * Split the dropdown into two labelled sections instead of filtering options
   * out, in the field kit's Link `groups` shape: the ones matching the first
   * section's `filters`, then everything else (a section with no `filters`).
   * `[{ label: '...', filters: { company_name: 'Frappe' } }, { label: '...' }]`
   * Only these two sections, alongside object (or empty) `filters`; any other
   * shape shows one flat list.
   */
  groups: { type: Array, default: null },
  /** The phone sheet's heading, for a field whose label sits outside it. */
  sheetTitle: { type: String, default: '' },
})

const emit = defineEmits(['update:modelValue', 'change'])

const attrs = useAttrs()
const controlId = useId()
const usesSheet = usePhonePickers()

const valuePropPassed = computed(() => 'value' in attrs)
const selectedOption = ref(null)

const value = computed({
  get: () => {
    let v = valuePropPassed.value ? attrs.value : props.modelValue

    if (isTranslatable(props.doctype)) return __(v)
    return v
  },
  set: (val) => {
    if (!val?.value) return
    selectedOption.value = val
    emit(valuePropPassed.value ? 'change' : 'update:modelValue', val.value)
  },
})

const autocomplete = ref(null)
const text = ref('')

// Compared by content: callers often pass inline objects, which are new on
// every parent render and would otherwise force a reload each time.
const searchSource = computed(() =>
  JSON.stringify([props.doctype, props.filters, props.groups]),
)

// One watcher, so a field sends one search when it mounts instead of one per
// watched value. A new doctype or filter always searches again; new text only
// searches if it differs from the last search.
watchDebounced(
  () => [autocomplete.value?.query || '', searchSource.value],
  ([query, source], [, previousSource] = []) => {
    text.value = query
    reload(query, source !== previousSource)
  },
  { debounce: 300, immediate: true },
)

// `filters` is only mergeable with a section's `filters` when it is a plain
// object; an array or a JSON string is left alone and the list stays flat.
function objectFilters() {
  const filters = props.filters
  if (Array.isArray(filters)) return filters.length ? null : {}
  if (typeof filters === 'string') return null
  return filters || {}
}

const matchingGroup = computed(() => props.groups?.[0])
const otherGroup = computed(() => props.groups?.[1])

const isGrouped = computed(() => {
  if (props.groups?.length !== 2 || otherGroup.value.filters) return false
  return Boolean(matchingGroup.value.filters && objectFilters())
})

function toOptions(data) {
  return data.map((option) => {
    return {
      label: option.label || option.value,
      value: option.value,
      description: stripHtml(option.description),
    }
  })
}

const options = createResource({
  url: 'frappe.desk.search.search_link',
  cache: [props.doctype, text.value, props.hideMe, props.filters, props.query],
  // GET so the browser can reuse a search for the 60s the endpoint allows
  method: 'GET',
  params: searchParams(text.value, props.filters),
  transform: (data) => {
    let allData = toOptions(data)
    // When grouped this resource only holds the second group, so retaining the
    // selection here would file it under the wrong label; see autocompleteOptions.
    if (isGrouped.value) return allData

    retainSelectedOption(allData)
    if (!props.hideMe && props.doctype == 'User') {
      allData.unshift({
        label: '@me',
        value: '@me',
      })
    }
    return allData
  },
})

// Holds the first section's matches; `options` then holds everything else.
// Not cached: the key can't include the sections, so links grouped by
// different organizations would share one resource and show each other's data.
const groupedOptions = createResource({
  url: 'frappe.desk.search.search_link',
  method: 'GET',
  params: searchParams(text.value, props.filters),
  transform: toOptions,
})

// The dropdown loads one page of results. A saved value missing from it would show its
// name, a random ID for some doctypes, so it is added with its record's title, fetched
// only once that page has loaded without it.
const savedOption = computed(() => {
  const v = value.value
  if (!v || selectedOption.value?.value === v) return null
  if (!options.data || (isGrouped.value && !groupedOptions.data)) return null
  const loaded = [...options.data, ...(groupedOptions.data || [])]
  if (loaded.some((option) => option.value === v)) return null
  const title = getRecordTitle(props.doctype, v)
  return title ? { label: title, value: v } : null
})

const autocompleteOptions = computed(() => {
  if (!isGrouped.value)
    return savedOption.value
      ? [savedOption.value, ...(options.data || [])]
      : options.data

  let matching = groupedOptions.data || []
  const others = options.data || []

  // retainSelectedOption's job for the grouped case: a selection that the
  // current search text filters out stays visible instead of looking cleared.
  // Neither group claims it, so it goes to the top of the first one.
  const selected = selectedOption.value || savedOption.value
  if (
    selected &&
    !matching.some((option) => option.value === selected.value) &&
    !others.some((option) => option.value === selected.value)
  ) {
    matching = [selected, ...matching]
  }

  return [
    { group: matchingGroup.value.label, items: matching },
    { group: otherGroup.value.label, items: others },
  ].filter((group) => group.items.length)
})

function stripHtml(html) {
  if (!html) return ''
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function retainSelectedOption(options) {
  const selected = selectedOption.value
  if (!selected || options.some((option) => option.value === selected.value))
    return
  options.unshift(selected)
}

function reload(val, force = false) {
  // the sheet runs its own search when it opens
  if (!props.doctype || usesSheet.value) return
  if (
    !force &&
    options.data?.length &&
    val === options.params?.txt &&
    props.doctype === options.params?.doctype
  )
    return

  if (!isGrouped.value) {
    options.update({ params: searchParams(val, props.filters) })
    options.reload()
    return
  }

  const baseFilters = objectFilters()
  const groupFilters = matchingGroup.value.filters

  // `!=` is null-safe in frappe (it wraps the column in ifnull), so
  // records with the field unset land in this group rather than nowhere.
  options.update({
    params: searchParams(val, {
      ...baseFilters,
      ...negateFilters(groupFilters),
    }),
  })
  options.reload()

  groupedOptions.update({
    params: searchParams(val, { ...baseFilters, ...groupFilters }),
  })
  groupedOptions.reload()
}

// A GET request sends every param as text, so filters go as JSON; without
// this an object filter would arrive as "[object Object]".
function searchParams(txt, filters) {
  const params = { txt, doctype: props.doctype }
  if (props.query) params.query = props.query
  if (filters) {
    params.filters =
      typeof filters === 'string' ? filters : JSON.stringify(filters)
  }
  return params
}

function negateFilters(filters) {
  return Object.fromEntries(
    Object.entries(filters).map(([fieldname, value]) => [
      fieldname,
      ['!=', value],
    ]),
  )
}

function pickFromSheet(val) {
  selectedOption.value = null
  emit(valuePropPassed.value ? 'change' : 'update:modelValue', val)
}

function clearValue(close) {
  selectedOption.value = null
  emit(valuePropPassed.value ? 'change' : 'update:modelValue', '')
  close()
}

const labelClasses = computed(() => {
  return [
    {
      sm: 'text-base',
      md: 'text-base',
    }[attrs.size || 'sm'],
    'text-ink-gray-5',
  ]
})

defineExpose({ reload })
</script>
