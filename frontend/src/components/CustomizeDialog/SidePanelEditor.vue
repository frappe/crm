<!-- The Side panel part as the panel draws it: field sections of one column, each row a label and the record's value. A section is selected, renamed and moved as in Details: a ring around the whole section, its title line the drag handle, ⋯ on hover. Rows drag from anywhere on them, across sections; a right-click opens the target's menu. A hidden section (Visible: Never) draws its rows muted. While a panel row is hovered, a 2px line shows where a click would land it. Other side panel sections (People, SLA, Contacts) are set in Arrange page. -->
<template>
  <Draggable
    :modelValue="editor.state.sections"
    itemKey="name"
    class="mx-auto flex w-[380px] flex-col gap-4 px-4 pb-10 pt-5"
    v-bind="{ ...drag.options, handle: '[data-section-handle]' }"
    @start="drag.onStart"
    @unchoose="drag.onUnchoose"
    @end="drag.onEnd"
    @update:modelValue="
      (sections) => drag.onUpdate(sections, editor.orderSections)
    "
  >
    <template #item="{ element: section }">
      <div
        data-section
        :data-section-name="section.name"
        class="group/section -mx-3 -my-1 flex cursor-pointer flex-col rounded-5 px-3 py-1"
        :class="
          editor.selectedSection.value === section &&
          'ring-1 ring-outline-gray-5'
        "
        @click.stop="editor.select.section(section)"
        @contextmenu="
          (event) =>
            event.customizeTarget || emit('context', event, 'section', section)
        "
      >
        <SectionHead
          look="panel"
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
          :modelValue="section.columns[0].fields.map((name) => ({ name }))"
          itemKey="name"
          group="customize-fields"
          :emptyInsertThreshold="24"
          class="customize-fields-list flex min-h-9 flex-col"
          :class="section.hidden && 'opacity-60'"
          v-bind="drag.options"
          @start="drag.onStart"
          @unchoose="drag.onUnchoose"
          @end="drag.onEnd"
          @update:modelValue="
            (items) =>
              drag.onUpdate(
                items,
                (names) =>
                  (section.columns[0].fields = editor.placeDropped(
                    names,
                    section,
                  )),
              )
          "
        >
          <template #item="{ element }">
            <div
              v-if="editor.state.fields[element.name]"
              data-field
              data-drag-handle
              :data-fieldname="element.name"
              class="relative -mx-2 flex h-9 cursor-grab items-center gap-2 rounded-4 border px-2 transition-colors duration-700 active:cursor-grabbing"
              :class="[
                editor.selection.value?.fieldname === element.name
                  ? 'border-outline-gray-5'
                  : 'border-transparent hover:bg-surface-gray-1',
                editor.justAdded.value === element.name && 'bg-surface-gray-1',
              ]"
              @click.stop="editor.select.field(element.name)"
              @contextmenu="emit('context', $event, 'field', element.name)"
            >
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
              <ConditionMark
                :field="fieldOf(element)"
                :fields="editor.state.fields"
              />
            </div>
            <span v-else hidden />
          </template>
          <template #footer>
            <div
              v-if="isLanding(section)"
              class="relative h-0"
              aria-hidden="true"
            >
              <span
                class="absolute inset-x-0 -top-px h-0.5 rounded-full bg-surface-gray-7"
              />
            </div>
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
      <AddSectionButton />
    </template>
  </Draggable>
</template>

<script setup>
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import { inject } from 'vue'
import Draggable from 'vuedraggable'
import AddSectionButton from './AddSectionButton.vue'
import ConditionMark from './ConditionMark.vue'
import { getFieldText } from './fieldValue'
import { CUSTOMIZE_RECORD } from './keys'
import SectionHead from './SectionHead.vue'
import { useJustAddedInView } from './useJustAddedInView'
import './customizeDrag.css'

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
const isLanding = (section) =>
  props.editor.isPreviewing.value &&
  props.editor.targetSection.value === section

useJustAddedInView(props.editor)
</script>
