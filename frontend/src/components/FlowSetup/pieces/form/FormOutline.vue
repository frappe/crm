<template>
  <TransitionGroup
    tag="div"
    move-class="transition-transform duration-200 ease-in-out motion-reduce:transition-none"
  >
    <template v-for="line in lines" :key="line.key">
      <FormFieldRow
        v-if="line.kind === 'field'"
        class="fill-part rounded-4"
        :row="line.row"
        :on="line.on"
        :movable="line.on"
        :is-first="line.isFirst"
        :is-last="line.isLast"
        :disabled="disabled"
        :focus-on-mount="line.key === addedKey"
        @change="change(line.row, $event)"
        @move="(by) => move(line, by)"
        @remove="deleteNewField(draft, line.key)"
        @dragstart="dragKey = line.key"
        @dragend="dragKey = ''"
        @drop="drop(line.at)"
      />
      <div
        v-else
        class="flex min-h-10 items-center gap-3 text-base"
        @dragover.prevent
        @drop.prevent="drop(line.at)"
      >
        <span
          class="min-w-0 truncate"
          :class="
            line.kind === 'section' && line.label
              ? 'font-semibold text-ink-gray-8'
              : 'text-ink-gray-5'
          "
        >
          {{ line.label }}
        </span>
        <span v-if="line.hint" class="ms-auto shrink-0 text-ink-gray-5">
          {{ line.hint }}
        </span>
      </div>
    </template>
  </TransitionGroup>
</template>

<script setup>
import FormFieldRow from './FormFieldRow.vue'
import { moveField } from '../../../FormEditor/formLayout'
import {
  addToForm,
  deleteNewField,
  getOffRows,
  getRow,
  removeFromForm,
} from '../../../FormEditor/formModel'
import { computed, ref } from 'vue'

/*
 * The draft as an outline: section rows, a "Column 2" row at a column break,
 * the fields under them, then the fields not on the form. A tick puts a field
 * on the form; drag moves it, across columns and sections too.
 */
const props = defineProps({
  draft: { type: Object, required: true },
  disabled: { type: Boolean, default: false },
  // a field just added with "New field": its label is typed first
  addedKey: { type: String, default: '' },
})

const dragKey = ref('')

const lines = computed(() => [...getFormLines(), ...getOffLines()])

// one untitled one-column section reads as a plain list, with no section row
function getFormLines() {
  const { sections } = props.draft
  const isPlain =
    sections.length === 1 &&
    !sections[0].label &&
    sections[0].columns.length === 1
  return sections.flatMap((section, sectionIndex) => [
    ...(isPlain ? [] : [getSectionLine(section, sectionIndex)]),
    ...section.columns.flatMap((column, columnIndex) =>
      getColumnLines(section, column, { sectionIndex, columnIndex }),
    ),
  ])
}

function getSectionLine(section, sectionIndex) {
  const count = section.columns.length
  return {
    kind: 'section',
    key: section.key,
    label: section.label || __('Untitled section'),
    hint: count > 1 ? __('{0} columns', [count]) : '',
    at: { section: sectionIndex, column: 0, index: 0 },
  }
}

function getColumnLines(section, column, { sectionIndex, columnIndex }) {
  const fields = column.keys
    .map((key) => getRow(props.draft, key))
    .filter(Boolean)
    .map((row, index) => ({
      kind: 'field',
      key: row.key,
      row,
      on: true,
      isFirst: index === 0,
      isLast: index === column.keys.length - 1,
      at: { section: sectionIndex, column: columnIndex, index },
    }))
  if (!columnIndex) return fields
  const head = {
    kind: 'column',
    key: `${section.key}-column-${columnIndex}`,
    label: __('Column {0}', [columnIndex + 1]),
    at: { section: sectionIndex, column: columnIndex, index: 0 },
  }
  return [head, ...fields]
}

function getOffLines() {
  const rows = getOffRows(props.draft)
  if (!rows.length) return []
  return [
    { kind: 'off', key: 'off-form', label: __('Not on the form'), at: null },
    ...rows.map((row) => ({ kind: 'field', key: row.key, row, at: null })),
  ]
}

function change(row, { on, ...patch }) {
  if (on === true) addToForm(props.draft, row)
  else if (on === false) removeFromForm(props.draft, row.key)
  Object.assign(row, patch)
}

function move(line, by) {
  moveField(props.draft.sections, line.key, {
    ...line.at,
    index: line.at.index + by,
  })
}

/* A drop on a line puts the field there; on the "Not on the form" part, it takes it off. */
function drop(at) {
  const key = dragKey.value
  dragKey.value = ''
  if (!key) return
  if (at) moveField(props.draft.sections, key, at)
  else removeFromForm(props.draft, key)
}
</script>
