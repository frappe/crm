<!-- The Details part as the page draws it: sections, each a row of columns of fields. A click selects a field, a section's title row, or a column (on the empty space around its fields: a ring on hover, a darker one when selected, drawn outside the column so nothing moves; hovering a field shows no ring). In a section with two or more columns the ringed column has a grip on its top edge to drag it with its fields. Fields drag by their box, across columns and sections; a right-click opens the target's menu. -->
<template>
  <Draggable
    :modelValue="editor.state.sections"
    itemKey="name"
    class="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 pb-10 pt-5"
    v-bind="{ ...drag.options, handle: '[data-section-handle]' }"
    @start="drag.onStart"
    @end="drag.onEnd"
    @update:modelValue="
      (sections) => drag.onUpdate(sections, editor.orderSections)
    "
  >
    <template #item="{ element: section }">
      <div data-section class="flex flex-col gap-2">
        <SectionHead
          class="-mx-8"
          :section="section"
          :menu="menus.sectionMenu(section)"
          :isSelected="editor.selectedSection.value === section"
          @select="editor.select.section(section)"
          @context="(event) => emit('context', event, 'section', section)"
        />
        <Draggable
          :modelValue="section.columns"
          itemKey="name"
          class="flex gap-6"
          v-bind="{ ...drag.options, handle: '[data-column-handle]' }"
          @start="drag.onStart"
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
              class="group/column relative -mx-2.5 -my-1.5 flex min-w-0 flex-1 cursor-pointer flex-col gap-2 rounded-5 px-2.5 py-1.5"
              :class="
                isColumnSelected(section, index)
                  ? 'ring-1 ring-outline-gray-5'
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
                class="flex min-h-9 flex-col gap-2"
                v-bind="drag.options"
                @start="drag.onStart"
                @end="drag.onEnd"
                @update:modelValue="
                  (items) =>
                    drag.onUpdate(items, (names) => (column.fields = names))
                "
              >
                <template #item="{ element }">
                  <div
                    v-if="editor.state.fields[element.name]"
                    data-field
                    data-drag-handle
                    class="group/field relative -mx-2 cursor-pointer rounded-5 border px-2 pb-2 pt-1.5"
                    :class="
                      editor.selection.value?.fieldname === element.name
                        ? 'border-outline-gray-5'
                        : 'border-transparent hover:border-outline-gray-3'
                    "
                    @click.stop="editor.select.field(element.name)"
                    @contextmenu="
                      (event) => {
                        event.customizeTarget = true
                        emit('context', event, 'field', element.name)
                      }
                    "
                  >
                    <FieldPreview :field="editor.state.fields[element.name]" />
                    <span
                      class="lucide-grip-vertical absolute right-2 top-2 size-4 text-ink-gray-5"
                      :class="
                        editor.selection.value?.fieldname === element.name
                          ? ''
                          : 'invisible group-hover/field:visible'
                      "
                      aria-hidden="true"
                    />
                  </div>
                  <span v-else hidden />
                </template>
                <template #footer>
                  <div
                    v-if="!column.fields.length"
                    class="flex h-9 items-center text-base text-ink-gray-4"
                  >
                    {{ __('Drop a field here') }}
                  </div>
                </template>
              </Draggable>
            </div>
          </template>
        </Draggable>
      </div>
    </template>
    <template #footer>
      <p
        v-if="!editor.state.sections.length"
        class="flex h-9 items-center text-base text-ink-gray-5"
      >
        {{ __('No sections. Add a field from the right to start one.') }}
      </p>
    </template>
  </Draggable>
</template>

<script setup>
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import Draggable from 'vuedraggable'
import FieldPreview from './FieldPreview.vue'
import SectionHead from './SectionHead.vue'

const props = defineProps({
  /** A useLayoutEditor for Details. */
  editor: { type: Object, required: true },
  /** Its useEditorMenus. */
  menus: { type: Object, required: true },
})
const emit = defineEmits(['context'])

// each list says how to apply its new order; Esc during a drag applies nothing
const drag = useSortDrag((names, apply) => apply(names))
const byName = (items, names) =>
  names.map((name) => items.find((item) => item.name === name))

function isColumnSelected(section, index) {
  const column = props.editor.selectedColumn.value
  return column?.section === section && column.index === index
}
</script>
