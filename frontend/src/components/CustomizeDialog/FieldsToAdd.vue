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
      <button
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
      <div v-show="isOpen.types" ref="types" class="flex flex-col">
        <TextInput
          v-model="typeQuery"
          size="md"
          :placeholder="__('Search field types')"
        >
          <template #prefix>
            <span
              class="lucide-search size-4 text-ink-gray-5"
              aria-hidden="true"
            />
          </template>
        </TextInput>
        <!-- two lanes, so the common types show without scrolling the panel -->
        <Draggable
          :modelValue="shownTypes"
          itemKey="name"
          :group="PANEL_GROUP"
          :sort="false"
          class="customize-panel-list -mx-2 mt-2 grid select-none grid-cols-2 gap-x-2"
          v-bind="panelDrag.options"
          @start="panelDrag.onStart"
          @clone="panelDrag.onClone"
          @end="panelDrag.onEnd"
        >
          <template #item="{ element }">
            <div
              data-drag-handle
              v-bind="newFieldChip(element.type)"
              :class="ROW"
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
        <div
          v-if="!shownTypes.length"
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
import { searchFieldTypes, searchFieldsToAdd } from './fieldSearch'
import { typeIcon } from './fieldTypes'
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
const shownTypes = computed(() =>
  searchFieldTypes(props.editor.newFieldTypes, typeQuery.value).map((type) => ({
    name: `type:${type}`,
    type,
  })),
)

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
