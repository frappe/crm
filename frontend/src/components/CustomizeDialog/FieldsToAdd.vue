<!-- The right panel with nothing selected, after desk v2's rest panel: two groups that fold, with the real side panel's group titles. "Fields not on this layout": a search and the doctype's fields the part does not place, in a list that scrolls inside itself. "New field": a search and the common field types; the other types come through the search. A click adds the field (or a new one of the type) where the editing area's landing line shows on hover; a drag, from anywhere on the row, places it exactly. -->
<template>
  <div class="flex flex-col">
    <button
      type="button"
      :class="TITLE"
      :aria-expanded="isOpen.fields"
      @click="isOpen.fields = !isOpen.fields"
    >
      <span class="truncate text-base font-semibold text-ink-gray-8">
        {{ __('Fields not on this layout') }}
      </span>
      <span :class="chevron(isOpen.fields)" aria-hidden="true" />
      <span v-if="!loading" class="text-base text-ink-gray-5">
        {{ editor.fieldsToAdd.value.length }}
      </span>
    </button>
    <div v-show="isOpen.fields" class="flex flex-col pb-3">
      <TextInput
        v-model="query"
        size="md"
        :placeholder="__('Search {0} fields', [doctypeLabel])"
      >
        <template #prefix>
          <span
            class="lucide-search size-4 text-ink-gray-5"
            aria-hidden="true"
          />
        </template>
      </TextInput>
      <div v-if="loading" class="mt-2 flex flex-col">
        <div v-for="row in 6" :key="row" class="flex h-8 items-center gap-2">
          <Skeleton class="size-4" />
          <Skeleton class="h-3 w-32" />
          <Skeleton class="ml-auto h-3 w-14" />
        </div>
      </div>
      <ContextMenu v-else :options="menuField ? rowMenu(menuField) : []">
        <Draggable
          :modelValue="shownFields"
          itemKey="name"
          :group="PANEL_GROUP"
          :sort="false"
          class="customize-panel-list -mx-2 mt-2 flex max-h-60 select-none flex-col overflow-y-auto"
          v-bind="panelDrag.options"
          @start="panelDrag.onStart"
          @clone="panelDrag.onClone"
          @end="panelDrag.onEnd"
        >
          <template #item="{ element }">
            <div
              data-drag-handle
              v-bind="
                chipAttributes({
                  label: element.label,
                  icon: typeIcon(element.type),
                })
              "
              :class="[ROW, openMenu === element.name && 'bg-surface-gray-1']"
              @click="editor.addField(element.name)"
              @mouseenter="editor.preview(true)"
              @mouseleave="editor.preview(false)"
              @contextmenu="menuField = element.name"
            >
              <span
                class="size-4 shrink-0 text-ink-gray-5"
                :class="typeIcon(element.type)"
                aria-hidden="true"
              />
              <span class="min-w-0 flex-1 truncate text-base text-ink-gray-9">
                {{ element.label }}
              </span>
              <CustomFieldBadge :field="element" />
              <span
                v-if="openMenu !== element.name"
                class="shrink-0 text-base text-ink-gray-5 group-hover/row:hidden"
              >
                {{ element.type }}
              </span>
              <!-- the menu keeps its button in place while it is open: a
                   hidden button leaves the menu nothing to sit under -->
              <span
                data-no-drag
                class="-mr-1 group-hover/row:block"
                :class="openMenu === element.name ? 'block' : 'hidden'"
                @click.stop
              >
                <Dropdown
                  align="end"
                  :open="openMenu === element.name"
                  :options="rowMenu(element.name)"
                  @update:open="
                    (open) =>
                      (openMenu = open
                        ? element.name
                        : openMenu === element.name
                          ? null
                          : openMenu)
                  "
                >
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="lucide-ellipsis"
                    :aria-label="__('{0} menu', [element.label])"
                  />
                </Dropdown>
              </span>
            </div>
          </template>
          <template #footer>
            <div
              v-if="!shownFields.length"
              class="flex h-8 items-center px-2 text-base text-ink-gray-5"
            >
              {{
                query
                  ? __('No field matches “{0}”', [query])
                  : __('Every {0} field is on this layout', [doctypeLabel])
              }}
            </div>
          </template>
        </Draggable>
      </ContextMenu>
    </div>

    <template v-if="editor.state.canChangeFields">
      <!-- in All types and a group, a back button takes the title's place -->
      <div
        v-if="isDeep"
        class="flex h-[42px] shrink-0 items-center gap-0.5 border-t border-outline-gray-1"
      >
        <Button
          variant="ghost"
          icon="lucide-arrow-left"
          class="-ml-1.5 shrink-0"
          :aria-label="
            drill.group.value
              ? __('Back to all types')
              : __('Back to common types')
          "
          @click="goBack"
        />
        <span class="truncate text-base font-semibold text-ink-gray-8">
          {{
            drill.group.value ? __(drill.group.value.label) : __('All types')
          }}
        </span>
        <span class="pl-1 text-base text-ink-gray-5">
          {{
            drill.group.value
              ? drill.group.value.types.length
              : drill.allCount.value
          }}
        </span>
      </div>
      <button
        v-else
        type="button"
        :class="TITLE"
        class="border-t border-outline-gray-1"
        :aria-expanded="isOpen.types"
        @click="isOpen.types = !isOpen.types"
      >
        <span class="truncate text-base font-semibold text-ink-gray-8">
          {{ __('New field') }}
        </span>
        <span :class="chevron(isOpen.types)" aria-hidden="true" />
      </button>
      <div v-show="isOpen.types || isDeep" ref="types" class="flex flex-col">
        <TextInput
          v-model="typeQuery"
          size="md"
          :placeholder="__('Search field types')"
          @keydown="onTypeSearchKey"
        >
          <template #prefix>
            <span
              class="lucide-search size-4 text-ink-gray-5"
              aria-hidden="true"
            />
          </template>
        </TextInput>
        <!-- the eight groups: a row opens its types -->
        <div
          v-if="drill.step.value === 'groups' && !typeQuery.trim()"
          class="-mx-2 mt-2 flex flex-col gap-0.5"
        >
          <button
            v-for="group in drill.groups.value"
            :key="group.label"
            type="button"
            :class="NAV_ROW"
            @click="openGroup(group.label)"
          >
            <span
              class="size-4 shrink-0 text-ink-gray-5"
              :class="group.icon"
              aria-hidden="true"
            />
            <span class="min-w-0 flex-1 truncate text-base text-ink-gray-9">
              {{ __(group.label) }}
            </span>
            <span
              class="w-5 shrink-0 text-right text-base tabular-nums text-ink-gray-5"
            >
              {{ group.types.length }}
            </span>
            <span
              class="lucide-chevron-right size-4 shrink-0 text-ink-gray-5"
              aria-hidden="true"
            />
          </button>
        </div>
        <!-- at rest and searching, two lanes, so the common types show
             without scrolling the panel; a group's types in one -->
        <Draggable
          v-else
          :modelValue="shownTypes"
          itemKey="name"
          :group="PANEL_GROUP"
          :sort="false"
          class="customize-panel-list -mx-2 mt-2 grid select-none gap-x-2"
          :class="isGroupList ? 'grid-cols-1 gap-y-0.5' : 'grid-cols-2'"
          v-bind="panelDrag.options"
          @start="panelDrag.onStart"
          @clone="panelDrag.onClone"
          @end="panelDrag.onEnd"
        >
          <template #item="{ element }">
            <div
              data-drag-handle
              v-bind="newFieldChip(element.type)"
              :class="isGroupList ? TALL_ROW : ROW"
              @click="editor.createField(element.type)"
              @mouseenter="editor.preview(true)"
              @mouseleave="editor.preview(false)"
            >
              <span
                class="size-4 shrink-0 text-ink-gray-5"
                :class="typeIcon(element.type)"
                aria-hidden="true"
              />
              <span class="min-w-0 flex-1 truncate text-base text-ink-gray-9">
                {{ __(element.type) }}
              </span>
            </div>
          </template>
        </Draggable>
        <button
          v-if="drill.hasAllTypesRow.value"
          type="button"
          :class="ALL_TYPES_ROW"
          @click="showAllTypes"
        >
          <span
            class="lucide-layout-grid size-4 shrink-0 text-ink-gray-5"
            aria-hidden="true"
          />
          <span class="min-w-0 flex-1 truncate text-base text-ink-gray-9">
            {{ __('All types') }}
          </span>
          <span class="shrink-0 text-base tabular-nums text-ink-gray-5">
            {{ drill.allCount.value }}
          </span>
          <span
            class="lucide-chevron-right size-4 shrink-0 text-ink-gray-5"
            aria-hidden="true"
          />
        </button>
        <div
          v-if="typeQuery.trim() && !shownTypes.length"
          class="flex h-8 items-center text-base text-ink-gray-5"
        >
          {{ __('No field type matches “{0}”', [typeQuery]) }}
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import { Button, ContextMenu, Dropdown, Skeleton, TextInput } from 'frappe-ui'
import { computed, nextTick, onBeforeUnmount, reactive, ref } from 'vue'
import Draggable from 'vuedraggable'
import CustomFieldBadge from './CustomFieldBadge.vue'
import { chipAttributes, newFieldChip } from './dragChip'
import { searchFieldsToAdd } from './fieldSearch'
import { typeIcon } from './fieldTypes'
import { useTypeDrill } from './typeDrill'
import './customizeDrag.css'

const props = defineProps({
  /** The part's useLayoutEditor. */
  editor: { type: Object, required: true },
  doctypeLabel: { type: String, required: true },
  partLabel: { type: String, required: true },
  /** A row's menu, by fieldname: one Add item per section. */
  rowMenu: { type: Function, required: true },
  /** The part's layout is loading: rows stand in for the list. */
  loading: { type: Boolean, default: false },
})

const ROW =
  'group/row flex h-8 shrink-0 cursor-grab items-center gap-2 rounded-4 px-2 hover:bg-surface-gray-1 active:cursor-grabbing'
// a type row in a group's one lane, and a row that opens a step (All types, a group)
const TALL_ROW =
  'flex h-9 shrink-0 cursor-grab items-center gap-2 rounded-4 px-2 hover:bg-surface-gray-1 active:cursor-grabbing'
const NAV_ROW =
  'flex h-9 w-full shrink-0 items-center gap-2 rounded-4 px-2 text-left hover:bg-surface-gray-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3'
// on the common types' lanes, under them
const ALL_TYPES_ROW =
  '-mx-2 flex h-8 shrink-0 items-center gap-2 rounded-4 px-2 text-left hover:bg-surface-gray-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3'
const TITLE =
  'flex h-[42px] w-full shrink-0 select-none items-center gap-1.5 text-left'
// a row is copied into a column; nothing drops back into the panel
const PANEL_GROUP = { name: 'customize-fields', pull: 'clone', put: false }
const chevron = (isOpen) => [
  'size-4 shrink-0 text-ink-gray-5',
  isOpen ? 'lucide-chevron-up' : 'lucide-chevron-down',
]

const isOpen = reactive({ fields: true, types: true })
const query = ref('')
const menuField = ref(null)
// the row whose ⋯ menu is open
const openMenu = ref(null)
const shownFields = computed(() =>
  searchFieldsToAdd(props.editor.fieldsToAdd.value, query.value),
)

const typeQuery = ref('')
const drill = useTypeDrill(
  () => props.editor.newFieldTypes,
  () => typeQuery.value,
)
const isDeep = computed(
  () => drill.step.value !== 'rest' && !typeQuery.value.trim(),
)
const isGroupList = computed(() => isDeep.value && drill.step.value === 'group')
const shownTypes = computed(() =>
  drill.types.value.map((type) => ({ name: `type:${type}`, type })),
)

// a step change keeps the search focused and the whole list in view
async function showStep(change) {
  change()
  types.value?.querySelector('input')?.focus({ preventScroll: true })
  await nextTick()
  types.value?.scrollIntoView({ block: 'nearest' })
}
const showAllTypes = () => showStep(drill.showAll)
const openGroup = (label) => showStep(() => drill.openGroup(label))
const goBack = () => showStep(drill.back)
// Backspace or ← in an empty search goes one step back
function onTypeSearchKey(event) {
  if (!isDeep.value || !['Backspace', 'ArrowLeft'].includes(event.key)) return
  event.preventDefault()
  drill.back()
}

// a row keeps its place, faded, while its copy is in the hand
const sortDrag = useSortDrag(() => {}, { leavesOrigin: false })
const panelDrag = {
  options: sortDrag.options,
  onStart(event) {
    props.editor.preview(false)
    sortDrag.onStart(event)
    event.item.classList.add('customize-panel-dragged')
  },
  onClone: (event) => event.clone.classList.add('customize-drag-origin'),
  onEnd(event) {
    event.item.classList.remove('customize-panel-dragged')
    sortDrag.onEnd()
  },
}
onBeforeUnmount(() => props.editor.preview(false))

const types = ref(null)
/** Opens the New field group and puts the cursor in its search. */
async function showTypes() {
  isOpen.types = true
  await nextTick()
  types.value?.scrollIntoView({ block: 'nearest' })
  types.value?.querySelector('input')?.focus()
}
defineExpose({ showTypes })
</script>
