<!-- A column's quiet "Add field" button (a section's in the one-column side panel) and the picker it opens under it (frappe-ui Combobox, button mode): one search line, then "Not on this layout" (the part's fields to add, as the right panel lists them) and "New field" (the common types before typing, every match after; only for who can make fields). The section's, the column's and its fields' menus open the same picker here (useAddField says where it lands). A field is added and the picker stays open for the next one; a type makes a new field and closes it. -->
<template>
  <span class="-ml-2 self-start" @click.stop>
    <Combobox
      v-model:query="query"
      trigger="button"
      size="md"
      :open="isOpen"
      :options="options"
      :filterable="false"
      :placeholder="placeholder"
      :emptyText="emptyText"
      :offset="6"
      @update:open="onOpen"
    >
      <template #trigger>
        <Button
          variant="ghost"
          icon-left="lucide-plus"
          :label="__('Add field')"
          :aria-label="ariaLabel"
          class="!text-ink-gray-6"
        />
      </template>
      <template #search-prefix>
        <span
          class="lucide-search size-4 shrink-0 text-ink-gray-5"
          aria-hidden="true"
        />
      </template>
      <template #item-label="{ item }">
        <span class="block w-48 truncate">{{ item.label }}</span>
      </template>
    </Combobox>
  </span>
</template>

<script setup>
import { Button, Combobox } from 'frappe-ui'
import { computed, h, ref, watch } from 'vue'
import { sectionLabel } from './editorMenus'
import { searchFieldTypes, searchFieldsToAdd } from './fieldSearch'
import { typeIcon } from './fieldTypes'

const props = defineProps({
  /** The part's useLayoutEditor. */
  editor: { type: Object, required: true },
  /** Its useAddField. */
  picker: { type: Object, required: true },
  section: { type: Object, required: true },
  /** The column it adds to: its index in the section; the section's end (getEndColumn) without one. */
  column: { type: Number, default: null },
  /** Whose fields it finds: the record type's, a table's for a row part. */
  doctypeLabel: { type: String, required: true },
})

// the common types before typing: the fields stay in view above them
const TYPES_AT_REST = 6

const query = ref('')
const canMakeFields = computed(() => props.editor.state.canChangeFields)
const placeholder = computed(() =>
  canMakeFields.value
    ? __('Search {0} fields and types', [props.doctypeLabel])
    : __('Search {0} fields', [props.doctypeLabel]),
)
const emptyText = computed(() =>
  query.value.trim()
    ? __('No field or type matches “{0}”', [query.value.trim()])
    : __('Every {0} field is on this layout', [props.doctypeLabel]),
)

const options = computed(() => {
  const fields = searchFieldsToAdd(
    props.editor.fieldsToAdd.value,
    query.value,
  ).map((field) => ({
    type: 'custom',
    key: field.name,
    label: field.label,
    icon: typeIcon(field.type),
    keepOpen: true,
    // the picker stays open with an empty search for the next field
    onClick: () => {
      props.picker.pickField(field.name)
      query.value = ''
    },
    slots: { suffix: () => quiet(field.type) },
  }))
  const types = canMakeFields.value
    ? searchFieldTypes(props.editor.newFieldTypes, query.value)
        .slice(0, query.value.trim() ? undefined : TYPES_AT_REST)
        .map((type) => ({
          type: 'custom',
          key: `type:${type}`,
          label: __(type),
          icon: typeIcon(type),
          onClick: () => props.picker.pickType(type),
          slots: { suffix: () => quiet('') },
        }))
    : []
  return [
    fields.length && { group: __('Not on this layout'), options: fields },
    types.length && { group: __('New field'), options: types },
  ].filter(Boolean)
})

const isOpen = computed(() =>
  props.picker.isOpenIn(props.section, props.column),
)
const ariaLabel = computed(() =>
  props.column !== null && props.section.columns.length > 1
    ? __('Add field to column {0} of {1}', [
        props.column + 1,
        sectionLabel(props.section),
      ])
    : __('Add field to {0}', [sectionLabel(props.section)]),
)
// a menu opens it too: each open starts with an empty search
watch(isOpen, (open) => open && (query.value = ''))

function onOpen(open) {
  if (!open) props.picker.close()
  else if (!isOpen.value)
    props.picker.open({ section: props.section.name, column: props.column })
}

// a fixed lane, so the picker keeps its width while the search narrows the list
const quiet = (text) =>
  h(
    'span',
    { class: 'w-20 shrink-0 text-right text-base text-ink-gray-5' },
    text,
  )
</script>
