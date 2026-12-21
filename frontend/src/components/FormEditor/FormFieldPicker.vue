<template>
  <Popover v-model:open="open" side="bottom" align="start" :offset="4">
    <template #trigger>
      <Button
        variant="ghost"
        icon-left="lucide-plus"
        :label="__('Add field')"
        :disabled="disabled"
      />
    </template>
    <template #default>
      <div class="flex w-80 flex-col" @keydown="onKeydown">
        <!-- a button has nothing to type into, so the menu has its own search line -->
        <div class="flex h-10 items-center border-b border-outline-gray-1 px-3">
          <input
            ref="search"
            v-model="query"
            class="h-full w-full border-0 bg-transparent p-0 text-base text-ink-gray-8 placeholder:text-ink-gray-4 focus:outline-none focus:ring-0"
            :placeholder="__('Search fields')"
            :aria-label="__('Search fields')"
            role="combobox"
            aria-expanded="true"
            :aria-activedescendant="activeId"
          />
        </div>
        <div
          role="listbox"
          class="flex max-h-72 flex-col overflow-y-auto p-1"
          :aria-label="__('Fields')"
        >
          <div
            v-for="(option, index) in options"
            :id="`${uid}-${index}`"
            :key="option.key"
            role="option"
            :aria-selected="index === active"
            class="flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-4 px-2 text-base"
            :class="{ 'bg-surface-gray-2': index === active }"
            @mousemove="active = index"
            @click="pick(option)"
          >
            <span class="min-w-0 flex-1 truncate text-ink-gray-8">
              {{ option.label }}
            </span>
            <Select
              v-if="option.isNew"
              v-model="newType"
              class="w-28 shrink-0"
              variant="ghost"
              :options="typeOptions"
              :aria-label="__('Field type')"
              @click.stop
            />
            <span v-else class="shrink-0 text-ink-gray-5">
              {{ option.type }}
            </span>
          </div>
          <div
            v-if="!matches.length"
            class="flex h-8 shrink-0 items-center px-2 text-base text-ink-gray-5"
          >
            {{
              query.trim()
                ? __('No {0} matches “{1}”', [fieldNoun, query.trim()])
                : __('Every field is on the form')
            }}
          </div>
        </div>
      </div>
    </template>
  </Popover>
</template>

<script setup>
import { NEW_FIELD_TYPES, getTypeLabel, guessType } from './formModel'
import { Button, Popover, Select } from 'frappe-ui'
import { computed, nextTick, ref, useId, useTemplateRef, watch } from 'vue'

/*
 * Add field: the fields not on the form, searched by label. A query that
 * names no field exactly offers a new field first, its type guessed from the words.
 */
const props = defineProps({
  // fields that can go on the form: { key, label, fieldtype, options, isNew, type }
  fields: { type: Array, required: true },
  // "Lead field": what a field of the form's doctype is called
  fieldNoun: { type: String, required: true },
  disabled: { type: Boolean, default: false },
})
const emit = defineEmits(['pick'])

const uid = useId()
const open = ref(false)
const query = ref('')
const newType = ref('text')
const active = ref(0)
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
  const isExact = matches.value.some(
    (option) => option.label.toLowerCase() === text.toLowerCase(),
  )
  if (!text || isExact) return matches.value
  const create = {
    key: 'new',
    isNew: true,
    label: __('New field “{0}”', [text]),
  }
  return [create, ...matches.value]
})

const activeId = computed(() =>
  options.value.length ? `${uid}-${active.value}` : undefined,
)

watch(query, (text) => {
  newType.value = guessType(text)
  active.value = 0
})

watch(open, (isOpen) => {
  if (!isOpen) return
  query.value = ''
  active.value = 0
  nextTick(() => search.value?.focus())
})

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
  emit(
    'pick',
    option.isNew
      ? { label: query.value.trim(), type: newType.value }
      : { field: option.field },
  )
  open.value = false
}
</script>
