<!-- The Side panel part as the panel draws it: field sections of one column, each row a label and the record's value. Sections and rows are selectable and drag, rows across sections; a right-click opens the target's menu. Other side panel sections (People, SLA, Contacts) are set in Arrange page. -->
<template>
  <Draggable
    :modelValue="editor.state.sections"
    itemKey="name"
    class="mx-auto flex w-[380px] flex-col gap-4 px-4 pb-10 pt-5"
    v-bind="{ ...drag.options, handle: '[data-section-handle]' }"
    @start="drag.onStart"
    @end="drag.onEnd"
    @update:modelValue="
      (sections) => drag.onUpdate(sections, editor.orderSections)
    "
  >
    <template #item="{ element: section }">
      <div data-section class="flex flex-col">
        <SectionHead
          class="-mx-2"
          :section="section"
          :menu="menus.sectionMenu(section)"
          :isSelected="editor.selectedSection.value === section"
          @select="editor.select.section(section)"
          @context="(event) => emit('context', event, 'section', section)"
        />
        <Draggable
          :modelValue="section.columns[0].fields.map((name) => ({ name }))"
          itemKey="name"
          group="customize-fields"
          :emptyInsertThreshold="24"
          class="flex min-h-9 flex-col"
          v-bind="drag.options"
          @start="drag.onStart"
          @end="drag.onEnd"
          @update:modelValue="
            (items) =>
              drag.onUpdate(
                items,
                (names) => (section.columns[0].fields = names),
              )
          "
        >
          <template #item="{ element }">
            <div
              v-if="editor.state.fields[element.name]"
              data-field
              data-drag-handle
              class="group/row relative -mx-2 flex h-9 cursor-pointer items-center gap-2 rounded-4 border px-2"
              :class="
                editor.selection.value?.fieldname === element.name
                  ? 'border-outline-gray-5'
                  : 'border-transparent hover:bg-surface-gray-1'
              "
              @click.stop="editor.select.field(element.name)"
              @contextmenu="emit('context', $event, 'field', element.name)"
            >
              <span
                class="lucide-grip-vertical absolute -left-5 size-4 text-ink-gray-4"
                :class="
                  editor.selection.value?.fieldname === element.name
                    ? ''
                    : 'invisible group-hover/row:visible'
                "
                aria-hidden="true"
              />
              <span
                class="w-[138px] shrink-0 truncate text-base text-ink-gray-6"
              >
                {{ fieldOf(element).label || element.name }}
                <span v-if="fieldOf(element).reqd" class="text-ink-red-4"
                  >*</span
                >
              </span>
              <span class="min-w-0 flex-1 truncate text-base text-ink-gray-9">
                {{
                  getFieldText(
                    fieldOf(element),
                    record.doc,
                    record.titles?.data,
                  )
                }}
              </span>
            </div>
            <span v-else hidden />
          </template>
          <template #footer>
            <div
              v-if="!section.columns[0].fields.length"
              class="flex h-9 items-center text-base text-ink-gray-4"
            >
              {{ __('Drop a field here') }}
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
import { inject } from 'vue'
import Draggable from 'vuedraggable'
import { getFieldText } from './fieldValue'
import { CUSTOMIZE_RECORD } from './keys'
import SectionHead from './SectionHead.vue'

const props = defineProps({
  /** A useLayoutEditor for the Side Panel. */
  editor: { type: Object, required: true },
  /** Its useEditorMenus. */
  menus: { type: Object, required: true },
})
const emit = defineEmits(['context'])

const record = inject(CUSTOMIZE_RECORD)
const drag = useSortDrag((names, apply) => apply(names))
const fieldOf = (element) => props.editor.state.fields[element.name]
</script>
