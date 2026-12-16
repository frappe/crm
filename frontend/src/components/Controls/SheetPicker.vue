<!-- A Select or Link field on a phone: the value and a chevron, which open a bottom sheet to pick from. -->
<template>
  <div class="flex w-full flex-col gap-1.5">
    <label v-if="label" :for="controlId" class="text-xs text-ink-gray-5">
      {{ label }}
      <span v-if="required" class="text-ink-red-4" aria-hidden="true">*</span>
    </label>
    <slot name="target" :open="open" :toggle-popover="toggle">
      <button
        :id="controlId"
        type="button"
        class="flex h-7 w-full items-center gap-2 rounded-4 bg-surface-gray-2 px-2 text-left text-base hover:bg-surface-gray-3 disabled:cursor-not-allowed disabled:opacity-50"
        :disabled="disabled"
        :aria-haspopup="'dialog'"
        :aria-expanded="open"
        @click="open = true"
      >
        <slot name="prefix" />
        <span
          class="min-w-0 flex-1 truncate"
          :class="display ? 'text-ink-gray-8' : 'text-ink-gray-4'"
        >
          {{ display || placeholder || __('Select') }}
        </span>
        <span
          class="lucide-chevron-down size-4 shrink-0 text-ink-gray-5"
          aria-hidden="true"
        />
      </button>
    </slot>
    <p v-if="description" class="text-p-sm text-ink-gray-5">
      {{ description }}
    </p>

    <BottomSheet
      v-model:open="open"
      :title="sheetTitle || label || placeholder"
    >
      <!-- a full height sheet keeps its size as results come and go, with room for the keyboard -->
      <div
        class="flex flex-col px-2 pb-8"
        :class="{ 'min-h-[calc(90dvh-5rem)]': fullHeight }"
      >
        <div
          v-if="isLink || allowCustom || selectOptions.length > 12"
          class="px-2 pb-2"
        >
          <TextInput
            v-model="query"
            type="search"
            :placeholder="__('Search')"
            :aria-label="__('Search')"
          >
            <template #prefix>
              <span
                class="lucide-search size-4 text-ink-gray-5"
                aria-hidden="true"
              />
            </template>
          </TextInput>
        </div>
        <template v-for="section in shownSections" :key="section.label">
          <h4
            v-if="section.label"
            class="px-3 pb-1 pt-3 text-sm text-ink-gray-5"
          >
            {{ section.label }}
          </h4>
          <button
            v-for="option in section.options"
            :key="option.value"
            type="button"
            class="flex items-center gap-3 rounded-4 px-3 py-2.5 text-start hover:bg-surface-gray-2"
            :aria-pressed="option.value === modelValue"
            @click="choose(option.value, option)"
          >
            <slot name="item-prefix" :item="option" />
            <span class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span class="truncate text-p-base text-ink-gray-8">
                {{ option.label }}
              </span>
              <span
                v-if="option.description"
                class="truncate text-sm text-ink-gray-5"
              >
                {{ option.description }}
              </span>
            </span>
            <span
              v-if="option.value === modelValue"
              class="lucide-check size-4 shrink-0 text-ink-gray-7"
              aria-hidden="true"
            />
          </button>
        </template>
        <button
          v-if="customValue"
          type="button"
          class="flex items-center gap-3 rounded-4 px-3 py-2.5 text-start text-p-base text-ink-gray-8 hover:bg-surface-gray-2"
          @click="choose(customValue)"
        >
          {{ __('Use "{0}"', [customValue]) }}
        </button>
        <p
          v-if="!hasOptions && !customValue && !searching"
          class="px-3 py-6 text-center text-sm text-ink-gray-5"
        >
          {{ query ? __('No results for "{0}"', [query]) : __('No options') }}
        </p>
        <button
          v-if="canCreate"
          type="button"
          class="mt-1 flex items-center gap-2 border-t border-outline-gray-1 px-3 py-2.5 text-start text-p-base text-ink-gray-8 hover:bg-surface-gray-2"
          @click="emit('create', query, () => (open = false))"
        >
          <span class="lucide-plus size-4" aria-hidden="true" />
          {{ createLabel || __('Create New') }}
        </button>
        <button
          v-if="canClear"
          type="button"
          class="mt-1 border-t border-outline-gray-1 px-3 py-2.5 text-start text-p-base text-ink-gray-6 hover:bg-surface-gray-2"
          @click="choose('')"
        >
          {{ __('Clear') }}
        </button>
      </div>
    </BottomSheet>
  </div>
</template>

<script setup>
import { getValueTitle } from '@/components/CustomizeDialog/conditionValues'
import { useBackClose } from '@/composables/phone'
import { watchDebounced } from '@vueuse/core'
import { BottomSheet, TextInput, frappeRequest } from 'frappe-ui'
import { computed, ref, useId, watch } from 'vue'

const props = defineProps({
  modelValue: { type: [String, Number], default: '' },
  label: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  description: { type: String, default: '' },
  /** The sheet's heading, for a field whose label sits outside it. */
  sheetTitle: { type: String, default: '' },
  /** Select: strings or `{ label, value }`. Leave out for a Link. */
  options: { type: Array, default: null },
  /** Link: the doctype to search. */
  doctype: { type: String, default: '' },
  filters: { type: [Array, Object, String], default: () => [] },
  /**
   * Link: labelled sections, as the field kit's Link `groups`: a record shows in its first
   * matching section, and a section with no `filters` takes everything else. Needs object
   * (or empty) `filters`; any other shape shows one flat list.
   */
  groups: { type: Array, default: null },
  /** Link: a whitelisted link query to search with instead of the doctype's own search. */
  linkQuery: { type: String, default: '' },
  /** Link: `{ label, value }` options above the records while their label matches, such as `@me`. */
  extraOptions: { type: Array, default: () => [] },
  required: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  /** Link: offer Create New, which emits `create(query, close)`. */
  canCreate: { type: Boolean, default: false },
  /** Create New's label, translated. */
  createLabel: { type: String, default: '' },
  /** Select: the searched text can be picked as a value of its own, as an Autocomplete's. */
  allowCustom: { type: Boolean, default: false },
  /** The sheet takes the full height it may have, as a search over many records needs. */
  fullHeight: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue', 'pick', 'create'])

// the rows each section shows
const PAGE = 10

const controlId = useId()
// the sheet; a caller with no target of its own opens it with v-model:open
const open = defineModel('open', { type: Boolean, default: false })
const query = ref('')
const isLink = computed(() => !props.options)

useBackClose(
  () => open.value,
  () => (open.value = false),
)

const selectOptions = computed(() =>
  (props.options || []).map((option) =>
    typeof option === 'object'
      ? {
          label: option.label ?? option.value,
          value: option.value,
          description: option.description,
        }
      : { label: String(option), value: option },
  ),
)

const results = ref([])
const searching = ref(false)
let lastSearch = 0

// a reopened sheet shows nothing from its last search, which may be another doctype's
watch(
  open,
  (isOpen) => {
    if (!isOpen) return
    query.value = ''
    results.value = []
    if (isLink.value) runSearch('')
  },
  { immediate: true },
)

watchDebounced(query, (text) => open.value && isLink.value && runSearch(text), {
  debounce: 300,
})

async function runSearch(text) {
  const searchId = ++lastSearch
  searching.value = true
  const queries = sectionQueries()
  const answers = await Promise.all(
    queries.map((section) => searchLink(text, section)),
  ).catch(() => queries.map(() => []))
  if (searchId !== lastSearch) return
  const seen = new Set()
  const extra = props.extraOptions.filter((option) =>
    option.label.toLowerCase().includes(text.toLowerCase()),
  )
  results.value = queries.map((section, index) => ({
    label: section.label || '',
    options: [...(index ? [] : extra), ...answers[index]]
      .filter((option) => !seen.has(option.value) && seen.add(option.value))
      .slice(0, PAGE + (index ? 0 : extra.length)),
  }))
  searching.value = false
}

// one search per section; a later one asks for more, as earlier ones may take some of its records
function sectionQueries() {
  const filters = objectFilters()
  if (!props.groups?.length || !filters) return [{ filters: props.filters }]
  return props.groups.map((group, index) => ({
    label: group.label,
    filters: { ...group.filters, ...filters },
    limit: PAGE * (index + 1),
  }))
}

function objectFilters() {
  const filters = props.filters
  if (Array.isArray(filters)) return filters.length ? null : {}
  if (typeof filters === 'string') return null
  return filters || {}
}

// GET, so the browser can reuse a search for the 60s the endpoint allows
async function searchLink(text, { filters, limit }) {
  const rows = await frappeRequest({
    url: 'frappe.desk.search.search_link',
    method: 'GET',
    params: {
      txt: text,
      doctype: props.doctype,
      // a GET sends text, so an object filter goes as JSON
      filters: typeof filters === 'string' ? filters : JSON.stringify(filters),
      ...(limit ? { page_length: limit } : {}),
      ...(props.linkQuery ? { query: props.linkQuery } : {}),
    },
  })
  return (rows || []).map((row) => ({
    label: row.label || row.value,
    value: row.value,
    description: stripHtml(row.description),
  }))
}

const shownSections = computed(() => {
  if (isLink.value)
    return results.value.filter((section) => section.options.length)
  const text = query.value.toLowerCase()
  // an empty option is offered as Clear, below the list
  const options = selectOptions.value.filter(
    (option) =>
      option.value !== '' && String(option.label).toLowerCase().includes(text),
  )
  return [{ label: '', options }]
})

const hasOptions = computed(() =>
  shownSections.value.some((section) => section.options.length),
)

// the searched text, when no option already is that text
const customValue = computed(() => {
  const text = query.value.trim()
  if (!props.allowCustom || !text) return ''
  const taken = selectOptions.value.some(
    (option) => String(option.value) === text || String(option.label) === text,
  )
  return taken ? '' : text
})

// a Select clears only to an empty option it offers
const canClear = computed(() => {
  if (!props.modelValue || props.required) return false
  return (
    isLink.value ||
    props.allowCustom ||
    selectOptions.value.some((option) => option.value === '')
  )
})

const display = computed(() => {
  if (!props.modelValue) return ''
  const option = [...selectOptions.value, ...props.extraOptions].find(
    (option) => option.value == props.modelValue,
  )
  if (option) return option.label ?? props.modelValue
  // a Link shows its record's title, such as a user's full name, not the record's ID
  return isLink.value
    ? getValueTitle(
        { fieldtype: 'Link', options: props.doctype },
        props.modelValue,
      )
    : props.modelValue
})

/** Emits the value, and `pick` with the option it came from (none for Clear or a typed value). */
function choose(value, option = null) {
  emit('update:modelValue', value)
  emit('pick', option)
  open.value = false
}

function toggle() {
  open.value = !open.value
}

function stripHtml(html) {
  return (html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
</script>
