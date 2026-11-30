<!-- A Table MultiSelect field on a phone: the picked values, which open a searchable bottom sheet; each tap adds or removes one. -->
<template>
  <PickerTrigger
    :display="display"
    :placeholder="placeholder"
    :disabled="disabled"
    :aria-label="sheetTitle"
    :aria-expanded="open"
    @click="open = true"
  />
  <BottomSheet v-model:open="open" :title="sheetTitle">
    <div class="flex flex-col px-2 pb-8">
      <div class="px-2 pb-2">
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
      <button
        v-for="option in shownOptions"
        :key="option.value"
        type="button"
        class="flex items-center gap-3 rounded-4 px-3 py-2.5 text-start hover:bg-surface-gray-2"
        :aria-pressed="picked.includes(option.value)"
        @click="toggle(option.value)"
      >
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
          v-if="picked.includes(option.value)"
          class="lucide-check size-4 shrink-0 text-ink-gray-7"
          aria-hidden="true"
        />
      </button>
      <p
        v-if="!shownOptions.length && !search.loading"
        class="px-3 py-6 text-center text-sm text-ink-gray-5"
      >
        {{ query ? __('No results for "{0}"', [query]) : __('No options') }}
      </p>
      <div class="flex gap-2 px-2 pt-3">
        <Button
          v-if="picked.length"
          class="flex-1"
          size="lg"
          :label="__('Clear')"
          @click="setPicked([])"
        />
        <Button
          class="flex-1"
          size="lg"
          variant="solid"
          :label="__('Done')"
          @click="open = false"
        />
      </div>
    </div>
  </BottomSheet>
</template>

<script setup>
import PickerTrigger from '@/components/Controls/PickerTrigger.vue'
import { useBackClose } from '@/composables/phone'
import { watchDebounced } from '@vueuse/core'
import { BottomSheet, Button, TextInput, createResource } from 'frappe-ui'
import { computed, ref, watch } from 'vue'

const props = defineProps({
  /** The child table's rows. */
  modelValue: { type: Array, default: () => [] },
  /** The child table's Link field: the rows hold its value. */
  linkField: { type: Object, required: true },
  sheetTitle: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue', 'change'])

const open = ref(false)
const query = ref('')

useBackClose(
  () => open.value,
  () => (open.value = false),
)

const picked = computed(() =>
  (props.modelValue || []).map((row) => row[props.linkField.fieldname]),
)
const display = computed(() => {
  const values = picked.value
  if (values.length <= 2) return values.join(', ')
  return `${values.slice(0, 2).join(', ')} +${values.length - 2}`
})

const search = createResource({
  url: 'frappe.desk.search.search_link',
  method: 'GET',
  transform: (results) =>
    results.map((result) => ({
      label: result.label || result.value,
      value: result.value,
      description: (result.description || '').replace(/<[^>]*>/g, ' ').trim(),
    })),
})

function runSearch(text) {
  search.submit({ txt: text, doctype: props.linkField.options })
}

watch(open, (isOpen) => {
  if (!isOpen) return
  query.value = ''
  runSearch('')
})
watchDebounced(query, (text) => open.value && runSearch(text), {
  debounce: 300,
})

// picked values stay on top, so a search never hides what is already chosen
const shownOptions = computed(() => {
  const results = search.data || []
  const extra = picked.value
    .filter((value) => !results.some((option) => option.value === value))
    .filter((value) => value.toLowerCase().includes(query.value.toLowerCase()))
    .map((value) => ({ label: value, value }))
  return [...extra, ...results]
})

function toggle(value) {
  const values = picked.value.includes(value)
    ? picked.value.filter((picked) => picked !== value)
    : [...picked.value, value]
  setPicked(values)
}

// rows already there keep their name, so the server updates them in place
function setPicked(values) {
  const fieldname = props.linkField.fieldname
  const rows = values.map(
    (value) =>
      props.modelValue.find((row) => row[fieldname] === value) || {
        [fieldname]: value,
      },
  )
  emit('update:modelValue', rows)
  emit('change', rows)
}
</script>
