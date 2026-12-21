<template>
  <div
    class="flex flex-col"
    :class="phone ? 'w-full' : 'w-80'"
    @keydown="onKeydown"
  >
    <!-- a button has nothing to type into, so the menu has its own search line -->
    <div
      class="flex shrink-0 items-center border-b border-outline-gray-1 px-3"
      :class="phone ? 'h-11' : 'h-10'"
    >
      <input
        ref="search"
        v-model="query"
        class="h-full w-full border-0 bg-transparent p-0 text-base text-ink-gray-8 placeholder:text-ink-gray-4 focus:outline-none focus:ring-0"
        :placeholder="isCreating ? __('New field label') : __('Search fields')"
        :aria-label="isCreating ? __('New field label') : __('Search fields')"
        role="combobox"
        aria-expanded="true"
        :aria-activedescendant="activeId"
      />
    </div>
    <div
      role="listbox"
      class="flex flex-col overflow-y-auto p-1"
      :class="phone ? 'max-h-[60dvh]' : 'max-h-72'"
      :aria-label="__('Fields')"
    >
      <div
        v-for="(option, index) in options"
        :id="`${uid}-${index}`"
        :key="option.key"
        role="option"
        :aria-selected="index === active"
        class="flex shrink-0 cursor-pointer items-center gap-2 rounded-4 px-2 text-base"
        :class="[
          phone ? 'h-11' : 'h-8',
          { 'bg-surface-gray-2': index === active },
        ]"
        @mousemove="active = index"
        @click="pick(option)"
      >
        <span class="min-w-0 flex-1 truncate text-ink-gray-8">
          {{ option.label }}
        </span>
        <Select
          v-if="option.isNew && !option.isStart"
          v-model="newType"
          class="w-28 shrink-0"
          variant="ghost"
          :options="typeOptions"
          :aria-label="__('Field type')"
          @click.stop
        />
        <span v-else-if="!option.isNew" class="shrink-0 text-ink-gray-5">
          {{ option.type }}
        </span>
      </div>
      <div
        v-if="emptyText"
        class="flex shrink-0 items-center px-2 text-base text-ink-gray-5"
        :class="phone ? 'h-11' : 'h-8'"
      >
        {{ emptyText }}
      </div>
    </div>
  </div>
</template>

<script setup>
import { NEW_FIELD_TYPES, getTypeLabel, guessType } from './formModel'
import { Select } from 'frappe-ui'
import { computed, onMounted, ref, useId, useTemplateRef, watch } from 'vue'

/*
 * Add field's list: "New field…" first, then the fields not on the form,
 * searched by label. "New field…" turns the search line into the new field's
 * label; a query that names no field exactly also offers a new field, its
 * type guessed from the words.
 */
const props = defineProps({
  // fields that can go on the form: { key, label, fieldtype, options, isNew, type }
  fields: { type: Array, required: true },
  // "Lead field": what a field of the form's doctype is called
  fieldNoun: { type: String, required: true },
  // in a sheet: full width, 44px rows
  phone: { type: Boolean, default: false },
})
const emit = defineEmits(['pick'])

const uid = useId()
const query = ref('')
const newType = ref('text')
const active = ref(0)
const isCreating = ref(false)
const search = useTemplateRef('search')

const typeOptions = NEW_FIELD_TYPES.map((type) => ({
  label: type.label(),
  value: type.value,
}))

const matches = computed(() => {
  const text = query.value.trim().toLowerCase()
  return props.fields
    .filter((field) => field.label.toLowerCase().includes(text))
    .map((field) => ({
      key: field.key,
      label: field.label,
      type: getTypeLabel(field),
      field,
    }))
})

const options = computed(() => {
  const text = query.value.trim()
  const create = text && {
    key: 'new',
    isNew: true,
    label: __('New field “{0}”', [text]),
  }
  if (isCreating.value) return create ? [create] : []
  if (!text) {
    const start = {
      key: 'new',
      isNew: true,
      isStart: true,
      label: __('New field…'),
    }
    return [start, ...matches.value]
  }
  const isExact = matches.value.some(
    (option) => option.label.toLowerCase() === text.toLowerCase(),
  )
  return isExact ? matches.value : [create, ...matches.value]
})

const emptyText = computed(() => {
  const text = query.value.trim()
  if (isCreating.value) return text ? '' : __('Type the new field’s label')
  if (matches.value.length) return ''
  return text
    ? __('No {0} matches “{1}”', [props.fieldNoun, text])
    : __('Every field is on the form')
})

const activeId = computed(() =>
  options.value.length ? `${uid}-${active.value}` : undefined,
)

watch(query, (text) => {
  newType.value = guessType(text)
  active.value = 0
})

onMounted(() => search.value?.focus())

// keys work from the search line; the new field's type Select keeps its own
function onKeydown(event) {
  if (event.target !== search.value) return
  const count = options.value.length
  if (event.key === 'ArrowDown' && count) {
    event.preventDefault()
    active.value = (active.value + 1) % count
  } else if (event.key === 'ArrowUp' && count) {
    event.preventDefault()
    active.value = (active.value - 1 + count) % count
  } else if (event.key === 'Enter' && count) {
    event.preventDefault()
    pick(options.value[active.value])
  }
}

function pick(option) {
  if (option.isStart) {
    isCreating.value = true
    active.value = 0
    return search.value?.focus()
  }
  emit(
    'pick',
    option.isNew
      ? { label: query.value.trim(), type: newType.value }
      : { field: option.field },
  )
}
</script>
