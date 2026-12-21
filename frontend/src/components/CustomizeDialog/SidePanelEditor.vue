<!-- The Side panel part as the panel draws it: field sections of one column, each row a label and the record's value. A section is selected, renamed and moved as in Details: a ring around the whole section, its title line the drag handle, ⋯ on hover. Rows drag from anywhere on them, across sections; a right-click opens the target's menu. A hidden section (Visible: Never) draws its rows muted. Each section ends with a quiet Add field button (AddFieldPicker). While a panel row is hovered, or the Add field picker is open, a 2px line shows where a field would land. It draws inside a 380px outlined column, the panel's width, as desk v2's editor does, under one quiet line that says the other side panel blocks (People, SLA, Contacts) are set in Arrange page; a hairline parts the sections, as on the page. On the Inbox Panel part that line goes: its built-in blocks (SLA, Contacts or Person, Tasks, Other deals) sit among the sections as one-line lanes (BlockHead) that move and hide like a section and take no field. -->
<template>
  <div
    class="customize-editor mx-auto mb-10 mt-6 flex w-[380px] flex-col rounded-7 border border-outline-gray-2"
  >
    <p
      v-if="!isInboxPanel"
      class="flex h-10 items-center gap-2 px-4 text-base text-ink-gray-5"
    >
      <span class="lucide-lock size-4 shrink-0" aria-hidden="true" />
      <span class="truncate">{{
        __('Other blocks are set in Arrange page')
      }}</span>
    </p>
    <Draggable
      :modelValue="editor.state.sections"
      itemKey="name"
      class="flex flex-col"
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
          class="border-t border-outline-gray-1 px-4 py-2"
          :class="isInboxPanel && 'first:border-t-0'"
          v-bind="sectionChip(section)"
        >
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
                event.customizeTarget ||
                emit('context', event, 'section', section)
            "
          >
            <BlockHead
              v-if="section.block"
              :section="section"
              :menu="menus.sectionMenu(section)"
              :isSelected="editor.selectedSection.value === section"
            />
            <SectionHead
              v-else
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
              v-if="!section.block"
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
              <template #item="{ element, index: row }">
                <div
                  v-if="editor.state.fields[element.name]"
                  data-field
                  data-drag-handle
                  :data-fieldname="element.name"
                  v-bind="fieldChip(fieldOf(element))"
                  class="relative -mx-2 flex h-9 cursor-grab items-center gap-2 rounded-4 border px-2 transition-colors duration-700 active:cursor-grabbing"
                  :class="[
                    editor.selection.value?.fieldname === element.name
                      ? 'border-outline-gray-5'
                      : 'border-transparent hover:bg-surface-gray-1',
                    editor.justAdded.value === element.name &&
                      'bg-surface-gray-1',
                  ]"
                  @click.stop="editor.select.field(element.name)"
                  @contextmenu="emit('context', $event, 'field', element.name)"
                >
                  <span
                    v-if="picker.isLandingAt(section, 0, row)"
                    class="absolute inset-x-2 -top-px h-0.5 rounded-full bg-surface-gray-7"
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
                  <span
                    v-if="getMissingSetting(fieldOf(element))"
                    class="flex min-w-0 flex-1 items-center gap-1.5 text-base text-ink-amber-7"
                  >
                    <span
                      class="lucide-triangle-alert size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span class="truncate">
                      {{ getMissingSetting(fieldOf(element)) }}
                    </span>
                  </span>
                  <span
                    v-else
                    class="min-w-0 flex-1 truncate text-base text-ink-gray-9"
                  >
                    {{
                      getFieldText(
                        fieldOf(element),
                        record.doc,
                        record.titles?.data,
                      )
                    }}
                  </span>
                  <CustomFieldBadge :field="fieldOf(element)" />
                  <ConditionMark
                    :field="fieldOf(element)"
                    :fields="editor.state.fields"
                  />
                </div>
                <span v-else hidden />
              </template>
              <template #footer>
                <div
                  v-if="
                    picker.isLandingAt(
                      section,
                      0,
                      section.columns[0].fields.length,
                    )
                  "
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
            <AddFieldPicker
              v-if="!section.block"
              class="mt-2"
              :editor="editor"
              :picker="picker"
              :section="section"
              :doctypeLabel="doctypeLabel"
            />
          </div>
        </div>
      </template>
    </Draggable>
    <div class="flex flex-col border-t border-outline-gray-1 px-4 py-2">
      <p
        v-if="!editor.state.sections.length"
        class="flex h-9 items-center text-base text-ink-gray-5"
      >
        {{ __('No sections. Add a field from the right to start one.') }}
      </p>
      <AddSectionButton />
    </div>
  </div>
</template>

<script setup>
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import { inject } from 'vue'
import Draggable from 'vuedraggable'
import AddFieldPicker from './AddFieldPicker.vue'
import AddSectionButton from './AddSectionButton.vue'
import BlockHead from './BlockHead.vue'
import ConditionMark from './ConditionMark.vue'
import CustomFieldBadge from './CustomFieldBadge.vue'
import { fieldChip, sectionChip } from './dragChip'
import { getFieldText } from './fieldValue'
import { CUSTOMIZE_RECORD } from './keys'
import SectionHead from './SectionHead.vue'
import { getMissingSetting } from './typeSettings'
import { useJustAddedInView } from './useJustAddedInView'
import './customizeDrag.css'

const props = defineProps({
  /** A useLayoutEditor for the Side Panel. */
  editor: { type: Object, required: true },
  /** Its useEditorMenus. */
  menus: { type: Object, required: true },
  /** Its useAddField: the 2px line and each section's Add field. */
  picker: { type: Object, required: true },
  /** Whose fields Add field finds. */
  doctypeLabel: { type: String, required: true },
  /** The Inbox Panel part, whose built-in blocks come in its sections (`block: true`). */
  isInboxPanel: { type: Boolean, default: false },
})
const emit = defineEmits(['context'])

const record = inject(CUSTOMIZE_RECORD)
const drag = useSortDrag((names, apply) => apply(names))
const fieldOf = (element) => props.editor.state.fields[element.name]

useJustAddedInView(props.editor)
</script>
