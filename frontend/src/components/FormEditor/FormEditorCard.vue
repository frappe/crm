<template>
  <!-- the form as visitors see it, at the editor's sizes: one left edge for every line -->
  <div
    class="mx-auto flex w-full flex-col border border-outline-gray-2 bg-surface-base dark:bg-surface-gray-1"
    :class="
      phone ? 'gap-6 rounded-6 p-5' : 'max-w-[682px] gap-8 rounded-7 p-10'
    "
  >
    <div class="flex flex-col gap-1.5">
      <input
        v-model="model.title"
        class="w-full border-0 bg-transparent p-0 font-semibold text-ink-gray-9 placeholder:text-ink-gray-4 focus:outline-none focus:ring-0"
        :class="phone ? 'text-[20px] leading-7' : 'text-[24px] leading-8'"
        :placeholder="__('Form title')"
        :aria-label="__('Form title')"
      />
      <textarea
        ref="description"
        v-model="model.description"
        rows="1"
        class="w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-ink-gray-6 placeholder:text-ink-gray-4 focus:outline-none focus:ring-0"
        :class="phone ? 'text-base leading-5' : 'text-lg leading-6'"
        :placeholder="__('Add a description')"
        :aria-label="__('Description')"
        @input="fitDescription"
      />
    </div>
    <section
      v-for="(section, sectionIndex) in model.sections"
      :key="section.key"
      class="group/section flex flex-col gap-4"
    >
      <div
        class="group/title relative h-6 cursor-pointer rounded-4 focus-visible:outline-offset-[6px]"
        tabindex="0"
        role="button"
        :aria-pressed="isSelected('section', section.key)"
        :aria-label="section.label || __('Untitled section')"
        @click.stop="select('section', section.key)"
        @keydown.enter.prevent="select('section', section.key)"
        @keydown.space.prevent="select('section', section.key)"
      >
        <span
          aria-hidden="true"
          class="pointer-events-none absolute -inset-1.5 rounded-[14px] transition-colors duration-100 motion-reduce:transition-none"
          :class="
            isSelected('section', section.key)
              ? 'bg-surface-gray-1 shadow-[inset_0_0_0_2px_var(--ink-blue-4)] dark:bg-surface-elevation-2'
              : 'group-hover/title:bg-surface-gray-1 dark:group-hover/title:bg-surface-elevation-2'
          "
        />
        <span
          v-if="section.label"
          class="relative block truncate text-lg font-semibold leading-6 text-ink-gray-9"
        >
          {{ section.label }}
        </span>
        <span
          v-else
          class="relative block truncate text-lg leading-6 text-ink-gray-4 transition-opacity duration-100 group-hover/section:opacity-100 motion-reduce:transition-none"
          :class="isSelected('section', section.key) ? '' : 'opacity-0'"
        >
          {{ __('Add a section title') }}
        </span>
      </div>
      <div
        class="grid"
        :class="phone ? 'gap-4' : 'gap-x-6 gap-y-5'"
        :style="{
          gridTemplateColumns: phone
            ? 'minmax(0, 1fr)'
            : `repeat(${section.columns.length}, minmax(0, 1fr))`,
        }"
      >
        <Draggable
          v-for="(column, columnIndex) in section.columns"
          :key="columnIndex"
          :list="column.keys"
          :item-key="(key) => key"
          group="form-editor-fields"
          ghost-class="form-editor-ghost"
          :disabled="phone"
          :animation="150"
          class="flex min-h-9 min-w-0 flex-col"
          :class="phone ? 'gap-4' : 'gap-5'"
        >
          <template #item="{ element: key }">
            <FormEditorField
              v-if="getRow(model, key)"
              :row="getRow(model, key)"
              :phone
              :selected="isSelected('field', key)"
              @select="select('field', key)"
              @move="(by) => moveByKey(key, by)"
              @remove="emit('remove', key)"
            />
          </template>
          <template
            v-if="!column.keys.length && section.columns.length > 1 && !phone"
            #footer
          >
            <span class="flex h-9 items-center text-base text-ink-gray-4">
              {{ __('Drop a field here') }}
            </span>
          </template>
        </Draggable>
      </div>
      <div>
        <FormFieldPicker
          :fields="pickable"
          :field-noun="fieldNoun"
          @pick="emit('add', { section: sectionIndex, ...$event })"
        />
      </div>
    </section>
    <div>
      <Button
        variant="ghost"
        icon-left="lucide-plus"
        :label="__('Add section')"
        @click.stop="addNewSection"
      />
    </div>
    <!-- Discard + Submit, right-aligned, as on the public page; the button label lives in the Form view -->
    <div class="flex justify-end gap-2.5" @click.stop="select('form')">
      <Button size="md" variant="subtle" :label="__('Discard')" />
      <Button
        size="md"
        variant="solid"
        :label="model.submitLabel.trim() || __('Submit')"
      />
    </div>
  </div>
</template>

<script setup>
import FormEditorField from './FormEditorField.vue'
import FormFieldPicker from './FormFieldPicker.vue'
import { addSection, findField, moveField } from './formLayout'
import { getRow } from './formModel'
import { Button } from 'frappe-ui'
import { nextTick, onMounted, useTemplateRef, watch } from 'vue'
import Draggable from 'vuedraggable'

/*
 * The editor's card: title, description, sections of columns of fields, Add
 * field per section, Add section, and the form's buttons. It changes `model`
 * in place; a click on a part selects it for the panel.
 */
const props = defineProps({
  model: { type: Object, required: true },
  // { kind: 'form' | 'section' | 'field', key }
  selection: { type: Object, required: true },
  // fields Add field offers
  pickable: { type: Array, required: true },
  fieldNoun: { type: String, required: true },
  // the phone's sizes: columns stacked, no drag
  phone: { type: Boolean, default: false },
})
const emit = defineEmits(['select', 'add', 'remove'])

const description = useTemplateRef('description')

function isSelected(kind, key) {
  return props.selection.kind === kind && props.selection.key === key
}

function select(kind, key = '') {
  emit('select', { kind, key })
}

function addNewSection() {
  const section = addSection(props.model.sections)
  select('section', section.key)
}

/* Alt+↑/↓ within the column, Alt+←/→ to the column beside, keeping the field focused. */
function moveByKey(key, { by = 0, column = 0 }) {
  const at = findField(props.model.sections, key)
  const columns = props.model.sections[at.section].columns
  const target = at.column + column
  if (!columns[target]) return
  const index = column
    ? Math.min(at.index, columns[target].keys.length)
    : at.index + by
  if (index < 0 || (!column && index >= columns[target].keys.length)) return
  moveField(props.model.sections, key, {
    section: at.section,
    column: target,
    index,
  })
  nextTick(() => document.querySelector(`[data-key="${key}"]`)?.focus())
}

function fitDescription() {
  const element = description.value
  if (!element) return
  element.style.height = 'auto'
  element.style.height = `${element.scrollHeight}px`
}

onMounted(fitDescription)
watch(
  () => props.model.description,
  () => nextTick(fitDescription),
)
</script>

<style>
/* the dragged field, in its new place */
.form-editor-ghost {
  opacity: 0.45;
}
</style>
