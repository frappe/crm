<template>
  <ContextMenu
    :open="isMenuOpen"
    :options="menuOptions"
    @update:open="(open) => (isMenuOpen = open && !phone)"
  >
    <!-- the form as visitors see it, at the editor's sizes: one left edge for every line -->
    <div
      class="mx-auto flex w-full flex-col border border-outline-gray-2 bg-surface-base dark:bg-surface-gray-1"
      :class="
        phone ? 'gap-6 rounded-6 p-5' : 'max-w-[682px] gap-8 rounded-7 p-10'
      "
      @contextmenu="openMenu($event, menus.formMenu)"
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
        <!-- the title line; its fill and ring sit 6px outside it, so nothing moves -->
        <div class="relative">
          <div
            class="group/title relative h-6 cursor-pointer rounded-4 focus-visible:outline-offset-[6px]"
            tabindex="0"
            role="button"
            :aria-pressed="isSelected('section', section.key)"
            :aria-label="section.label || __('Untitled section')"
            @click.stop="select('section', section.key)"
            @dblclick.stop="rename('section', section.key)"
            @contextmenu="
              openMenu($event, () => menus.sectionMenu(sectionIndex), {
                kind: 'section',
                key: section.key,
              })
            "
            @keydown.enter.prevent="select('section', section.key)"
            @keydown.space.prevent="select('section', section.key)"
            @keydown.f2.prevent="rename('section', section.key)"
          >
            <span
              aria-hidden="true"
              class="pointer-events-none absolute -inset-1.5 rounded-6 transition-colors duration-100 motion-reduce:transition-none"
              :class="titleFill(section)"
            />
            <span
              v-if="isRenaming('section', section.key)"
              class="relative block text-lg font-semibold leading-6 text-ink-gray-9"
            >
              <FormEditorInlineName
                :label="section.label"
                :placeholder="__('Untitled section')"
                :aria-label="__('Section title')"
                @save="(text) => saveRename(section, text)"
                @cancel="renaming = null"
              />
            </span>
            <span
              v-else-if="section.label"
              class="relative block truncate text-lg font-semibold leading-6 text-ink-gray-9"
              :class="!phone && 'pe-[68px]'"
            >
              {{ section.label }}
            </span>
            <!-- an untitled section says so while it is empty, hovered or selected -->
            <span
              v-else
              class="relative block truncate text-lg leading-6 text-ink-gray-4 transition-opacity duration-100 group-hover/section:opacity-100 motion-reduce:transition-none"
              :class="
                isSelected('section', section.key) || isEmpty(section)
                  ? ''
                  : 'opacity-0'
              "
            >
              {{ __('Add a section title') }}
            </span>
          </div>
          <!-- Columns and ⋯ at the line's end: 4px inside its fill, shown on hover, focus or while selected -->
          <div
            v-if="!phone && !isRenaming('section', section.key)"
            class="absolute -end-0.5 top-1/2 flex -translate-y-1/2 items-center opacity-0 transition-opacity duration-100 focus-within:opacity-100 group-hover/section:opacity-100 motion-reduce:transition-none"
            :class="
              (isSelected('section', section.key) ||
                openActions === section.key) &&
              '!opacity-100'
            "
          >
            <Dropdown
              :options="columnOptions(section)"
              align="end"
              @update:open="(open) => setActions(section.key, open)"
            >
              <Button
                variant="ghost"
                icon="lucide-columns-2"
                :label="__('Columns')"
                :tooltip="__('Columns')"
              />
            </Dropdown>
            <Dropdown
              :options="menus.sectionMenu(sectionIndex)"
              align="end"
              @update:open="(open) => setActions(section.key, open)"
            >
              <Button
                variant="ghost"
                icon="lucide-ellipsis"
                :label="__('Section menu')"
              />
            </Dropdown>
          </div>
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
            filter="input"
            :prevent-on-filter="false"
            :disabled="phone"
            :animation="150"
            class="flex min-w-0 flex-col"
            :class="phone ? 'gap-4' : 'gap-5'"
            @contextmenu="
              openMenu(
                $event,
                () => menus.columnMenu(sectionIndex, columnIndex),
                { kind: 'section', key: section.key },
              )
            "
          >
            <template #item="{ element: key }">
              <FormEditorField
                v-if="getRow(model, key)"
                :row="getRow(model, key)"
                :phone
                :selected="isSelected('field', key)"
                :renaming="isRenaming('field', key)"
                @select="select('field', key)"
                @rename="rename('field', key)"
                @renamed="(text) => saveFieldLabel(key, text)"
                @context="
                  (event) =>
                    openMenu(event, () => menus.fieldMenu(key), {
                      kind: 'field',
                      key,
                    })
                "
                @move="(by) => moveByKey(key, by)"
                @remove="emit('remove', key)"
              />
            </template>
            <!-- each column ends with its own Add field, on the column's left edge -->
            <template v-if="!phone" #footer>
              <div>
                <FormFieldPicker
                  :open="isPickerOpen(sectionIndex, columnIndex)"
                  :fields="pickable"
                  :field-noun="fieldNoun"
                  @update:open="
                    (open) => setPicker(sectionIndex, columnIndex, open)
                  "
                  @pick="
                    emit('add', {
                      section: sectionIndex,
                      column: columnIndex,
                      ...$event,
                    })
                  "
                />
              </div>
            </template>
          </Draggable>
        </div>
        <!-- a phone stacks the columns, so one Add field ends the section -->
        <div v-if="phone">
          <FormFieldPicker
            :open="isPickerOpen(sectionIndex, 0)"
            :fields="pickable"
            :field-noun="fieldNoun"
            phone
            @update:open="(open) => setPicker(sectionIndex, 0, open)"
            @pick="emit('add', { section: sectionIndex, ...$event })"
          />
        </div>
      </section>
      <div>
        <Button
          variant="ghost"
          :size="phone ? 'lg' : 'sm'"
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
  </ContextMenu>
</template>

<script setup>
import FormEditorField from './FormEditorField.vue'
import FormEditorInlineName from './FormEditorInlineName.vue'
import FormFieldPicker from './FormFieldPicker.vue'
import { createFormMenus } from './formMenus'
import { addSection, findField, moveField, setColumns } from './formLayout'
import { getRow } from './formModel'
import { Button, ContextMenu, Dropdown } from 'frappe-ui'
import { nextTick, onMounted, ref, useTemplateRef, watch } from 'vue'
import Draggable from 'vuedraggable'

/*
 * The editor's card: title, description, sections of columns of fields, Add
 * field per section, Add section, and the form's buttons. It changes `model`
 * in place; a click on a part selects it for the panel, a double-click
 * renames it, a right-click opens its menu. A section's Columns and ⋯ show on hover.
 */
const props = defineProps({
  model: { type: Object, required: true },
  // { kind: 'form' | 'section' | 'field', key }
  selection: { type: Object, required: true },
  // fields Add field offers
  pickable: { type: Array, required: true },
  fieldNoun: { type: String, required: true },
  maxColumns: { type: Number, default: 2 },
  // the phone's sizes: columns stacked, no drag, no menus or renaming in place
  phone: { type: Boolean, default: false },
})
const emit = defineEmits(['select', 'add', 'remove'])

const description = useTemplateRef('description')
// { kind, key } of the label being renamed in place
const renaming = ref(null)
// { section, column } whose Add field is open
const picker = ref(null)
const isMenuOpen = ref(false)
const menuOptions = ref([])
// the section whose Columns or ⋯ menu is open keeps its buttons shown
const openActions = ref(null)

const menus = createFormMenus({
  model: () => props.model,
  maxColumns: () => props.maxColumns,
  select: (next) => emit('select', { key: '', ...next }),
  remove: (key) => emit('remove', key),
  rename,
  // a phone has one Add field per section, under the stacked columns
  addHere: (section, column) =>
    (picker.value = { section, column: props.phone ? 0 : column }),
})

function isSelected(kind, key) {
  return props.selection.kind === kind && props.selection.key === key
}

function isRenaming(kind, key) {
  return renaming.value?.kind === kind && renaming.value.key === key
}

function isEmpty(section) {
  return section.columns.every((column) => !column.keys.length)
}

function titleFill(section) {
  if (isRenaming('section', section.key))
    return 'bg-surface-base ring-1 ring-inset ring-outline-gray-4'
  if (isSelected('section', section.key))
    return 'bg-surface-gray-1 ring-1 ring-inset ring-outline-gray-4 dark:bg-surface-elevation-2'
  return 'group-hover/title:bg-surface-gray-1 dark:group-hover/title:bg-surface-elevation-2'
}

function select(kind, key = '') {
  emit('select', { kind, key })
}

function rename(kind, key) {
  if (props.phone) return
  select(kind, key)
  renaming.value = { kind, key }
}

function saveRename(section, text) {
  section.label = text
  renaming.value = null
}

function saveFieldLabel(key, text) {
  if (text !== null) getRow(props.model, key).label = text
  renaming.value = null
  nextTick(() => document.querySelector(`[data-key="${key}"]`)?.focus())
}

/* The innermost part's menu wins: a field's over its column's over the form's. */
function openMenu(event, makeOptions, target) {
  if (props.phone || event.formEditorMenu) return
  event.formEditorMenu = true
  menuOptions.value = makeOptions()
  if (target) select(target.kind, target.key)
}

function columnOptions(section) {
  return Array.from({ length: props.maxColumns }, (_, index) => ({
    label:
      index === 0 ? __('1 column') : __('{0} columns', [String(index + 1)]),
    selected: section.columns.length === index + 1,
    onClick: () => setColumns(section, index + 1),
  }))
}

function setActions(key, open) {
  openActions.value = open ? key : null
}

function isPickerOpen(section, column) {
  return picker.value?.section === section && picker.value.column === column
}

function setPicker(section, column, open) {
  if (open) picker.value = { section, column }
  else if (isPickerOpen(section, column)) picker.value = null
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
