<!-- A form part (Details, Quick entry, Required fields, a table row) as the page draws it, after what the part says above it (the default slot) and its tab row (TabRow), which shows the open tab's sections; `width` keeps a row part at its dialog's width on the same left lane: sections, each a title line over a row of columns of fields. A click selects a field, a section, or a column (on the empty space around its fields). A selected section has a 1px ring around the whole of it; a column has one on hover (lighter) and when selected; both rings sit in negative margin plus padding, so nothing moves, and hovering a field shows no ring. Sections drag by their title line, fields from anywhere on them, across columns and sections; in a section with two or more columns the ringed column has a grip on its top edge to drag it with its fields. A field or section held on a tab's name opens that tab, to drop it in there; released on the name, it goes to the end of that tab (useTabDrop). Every tab's sections are drawn, the closed tabs' hidden, so a drag goes on across a tab change. Each column ends with a quiet Add field button (AddFieldPicker). While a panel row is hovered, or the Add field picker is open, a 2px line shows where a field would land. A right-click opens the target's menu. A hidden section (Visible: Never) draws its fields muted. -->
<template>
  <div
    class="customize-editor mx-auto flex w-full max-w-3xl flex-col gap-3 px-5 pb-10 pt-5"
  >
    <slot />
    <TabRow
      :editor="editor"
      :dropTarget="tabDrop.target.value"
      :style="width && { maxWidth: width }"
      @context="(event, tab) => emit('context', event, 'tab', tab)"
    />
    <Draggable
      :modelValue="editor.state.sections"
      itemKey="name"
      class="flex flex-col gap-6"
      :class="isCarried && 'customize-carried'"
      :style="width && { maxWidth: width }"
      v-bind="{ ...drag.options, handle: '[data-section-handle]' }"
      @start="onSectionStart"
      @unchoose="drag.onUnchoose"
      @end="onSectionEnd"
      @update:modelValue="
        (sections) =>
          tabDrop.target.value || drag.onUpdate(sections, editor.orderSections)
      "
    >
      <template #item="{ element: section }">
        <div
          v-show="isShown(section)"
          data-section
          :data-section-name="section.name"
          v-bind="sectionChip(section)"
          class="group/section relative -mx-4 -my-3 flex cursor-pointer flex-col gap-3 rounded-5 px-4 py-3"
          :class="editor.selectedSection.value === section && SELECTED_RING"
          @click.stop="editor.select.section(section)"
          @contextmenu="
            (event) =>
              event.customizeTarget ||
              emit('context', event, 'section', section)
          "
        >
          <SectionHead
            :section="section"
            :menu="menus.sectionMenu(section)"
            :fields="editor.state.fields"
            :isSelected="editor.selectedSection.value === section"
            :isRenaming="editor.renaming.value === section.name"
            @rename="editor.rename.start(section)"
            @renameSave="(label) => editor.rename.save(section, label)"
            @renameCancel="editor.rename.cancel()"
          />
          <Draggable
            :modelValue="section.columns"
            itemKey="name"
            class="customize-drop-columns flex gap-6"
            :class="section.hidden && 'opacity-60'"
            v-bind="{ ...drag.options, handle: '[data-column-handle]' }"
            @start="drag.onStart"
            @unchoose="drag.onUnchoose"
            @end="drag.onEnd"
            @update:modelValue="
              (columns) =>
                drag.onUpdate(
                  columns,
                  (names) => (section.columns = byName(columns, names)),
                )
            "
          >
            <template #item="{ element: column, index }">
              <div
                data-column
                v-bind="columnChip(column)"
                :data-column-ring="
                  isColumnSelected(section, index) || undefined
                "
                class="group/column relative -mx-2.5 -my-1.5 flex min-w-0 flex-1 cursor-pointer flex-col gap-2 rounded-5 px-2.5 py-1.5"
                :class="
                  isColumnSelected(section, index)
                    ? SELECTED_RING
                    : 'ring-outline-gray-3 hover:ring-1 [&:has([data-field]:hover)]:ring-0'
                "
                @click.stop="editor.select.column(section, index)"
                @contextmenu="
                  (event) =>
                    event.customizeTarget ||
                    emit('context', event, 'column', { section, index })
                "
              >
                <span
                  v-if="section.columns.length > 1"
                  data-column-handle
                  class="absolute -top-2 left-1/2 flex -translate-x-1/2 cursor-grab bg-surface-base px-1"
                  :class="
                    isColumnSelected(section, index)
                      ? ''
                      : 'invisible group-hover/column:visible group-has-[[data-field]:hover]/column:invisible'
                  "
                  aria-hidden="true"
                >
                  <span class="lucide-grip-horizontal size-4 text-ink-gray-5" />
                </span>
                <span
                  v-if="column.label"
                  class="flex h-7 items-center truncate text-base-medium text-ink-gray-7"
                >
                  {{ column.label }}
                </span>
                <Draggable
                  :modelValue="column.fields.map((name) => ({ name }))"
                  itemKey="name"
                  group="customize-fields"
                  :emptyInsertThreshold="24"
                  class="customize-fields-list flex min-h-9 flex-col gap-2"
                  v-bind="drag.options"
                  @start="(event) => (drag.onStart(event), tabDrop.start())"
                  @unchoose="drag.onUnchoose"
                  @end="(event) => (drag.onEnd(), tabDrop.end(event))"
                  @update:modelValue="
                    (items) =>
                      drag.onUpdate(
                        items,
                        (names) =>
                          (column.fields = editor.placeDropped(names, section)),
                      )
                  "
                >
                  <template #item="{ element, index: row }">
                    <div
                      v-if="editor.state.fields[element.name]"
                      data-field
                      data-drag-handle
                      :data-fieldname="element.name"
                      v-bind="fieldChip(editor.state.fields[element.name])"
                      class="relative -mx-2 cursor-grab rounded-5 border px-2 pb-2 pt-1.5 transition-colors duration-700 active:cursor-grabbing"
                      :class="[
                        editor.selection.value?.fieldname === element.name
                          ? 'border-outline-gray-5'
                          : 'border-transparent hover:border-outline-gray-3',
                        editor.justAdded.value === element.name &&
                          'bg-surface-gray-1',
                      ]"
                      @click.stop="editor.select.field(element.name)"
                      @contextmenu="
                        (event) => {
                          event.customizeTarget = true
                          emit('context', event, 'field', element.name)
                        }
                      "
                    >
                      <span
                        v-if="picker.isLandingAt(section, index, row)"
                        class="absolute inset-x-2 -top-[5px] h-0.5 rounded-full bg-surface-gray-7"
                        aria-hidden="true"
                      />
                      <FieldPreview
                        :field="editor.state.fields[element.name]"
                        :fields="editor.state.fields"
                      />
                    </div>
                    <span v-else hidden />
                  </template>
                  <template #footer>
                    <div
                      v-if="
                        picker.isLandingAt(section, index, column.fields.length)
                      "
                      class="relative -mt-2 h-0"
                      aria-hidden="true"
                    >
                      <span
                        class="absolute inset-x-0 -top-px h-0.5 rounded-full bg-surface-gray-7"
                      />
                    </div>
                    <div
                      v-if="!column.fields.length"
                      class="flex h-9 items-center text-base text-ink-gray-4"
                    >
                      {{ __('Drop a field here') }}
                    </div>
                  </template>
                </Draggable>
                <AddFieldPicker
                  :editor="editor"
                  :picker="picker"
                  :section="section"
                  :column="index"
                  :doctypeLabel="doctypeLabel"
                />
              </div>
            </template>
          </Draggable>
        </div>
      </template>
      <template #footer>
        <p
          v-if="!editor.tabs.shown.value.length"
          class="flex h-9 items-center text-base text-ink-gray-5"
        >
          {{
            editor.tabs.hasRow.value
              ? __('No sections on this tab yet.')
              : __('No sections. Add a field from the right to start one.')
          }}
        </p>
        <AddSectionButton />
      </template>
    </Draggable>
  </div>
</template>

<script setup>
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import { computed, ref } from 'vue'
import Draggable from 'vuedraggable'
import AddFieldPicker from './AddFieldPicker.vue'
import AddSectionButton from './AddSectionButton.vue'
import { columnChip, fieldChip, sectionChip } from './dragChip'
import FieldPreview from './FieldPreview.vue'
import SectionHead from './SectionHead.vue'
import TabRow from './TabRow.vue'
import { useJustAddedInView } from './useJustAddedInView'
import { useTabDrop } from './useTabDrop'
import './customizeDrag.css'

const props = defineProps({
  /** A useLayoutEditor for a form part. */
  editor: { type: Object, required: true },
  /** Its useEditorMenus. */
  menus: { type: Object, required: true },
  /** Its useAddField: the 2px line and each section's Add field. */
  picker: { type: Object, required: true },
  /** Whose fields Add field finds. */
  doctypeLabel: { type: String, required: true },
  /** The sections' width, as a CSS length; the editing area's when null. */
  width: { type: String, default: null },
})
const emit = defineEmits(['context'])

const SELECTED_RING = 'ring-1 ring-outline-gray-5'

// each list says how to apply its new order; Esc during a drag applies nothing
const drag = useSortDrag((names, apply) => apply(names))
const findTab = (name) =>
  props.editor.state.tabs.find((tab) => tab.name === name)
const findSection = (name) =>
  props.editor.state.sections.find((section) => section.name === name)

const tabDrop = useTabDrop({
  open: (tabName) => props.editor.tabs.open(findTab(tabName)),
  // released on a tab's name: to the end of that tab, opened and selected
  drop(item, tabName) {
    const { tabs, select } = props.editor
    const tab = findTab(tabName)
    const { fieldname, sectionName } = item.dataset
    if (!tab) return
    if (fieldname) {
      tabs.moveField(fieldname, tab)
      select.field(fieldname)
    } else if (findSection(sectionName)) {
      tabs.moveSection(findSection(sectionName), tab)
      select.section(findSection(sectionName))
    }
  },
  // a section carried into another tab lands there, where its line shows
  land(item) {
    const section = findSection(item.dataset.sectionName)
    const open = props.editor.tabs.openTab.value
    if (section && open) section.tab = open.name
  },
})

// the section in the hand stays drawn while another tab is open
const draggedSection = ref(null)
function onSectionStart(event) {
  draggedSection.value = event.item?.dataset.sectionName ?? null
  drag.onStart(event)
  tabDrop.start()
}
function onSectionEnd(event) {
  drag.onEnd()
  tabDrop.end(event)
  draggedSection.value = null
}

// carried into another tab: the faded copy stays with its own, closed tab
const isCarried = computed(
  () =>
    draggedSection.value &&
    findSection(draggedSection.value)?.tab !==
      props.editor.tabs.openTab.value?.name,
)

function isShown(section) {
  const open = props.editor.tabs.openTab.value
  return (
    !open || section.tab === open.name || section.name === draggedSection.value
  )
}
const byName = (items, names) =>
  names.map((name) => items.find((item) => item.name === name))

function isColumnSelected(section, index) {
  const column = props.editor.selectedColumn.value
  return column?.section === section && column.index === index
}

useJustAddedInView(props.editor)
</script>
