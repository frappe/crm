<template>
  <ScrollArea ref="scroller" orientation="both" class="min-h-0 flex-1">
    <FrappeList
      divider="inset"
      :columns="columnTracks(columns, drafts)"
      :rowHeight="ROW_HEIGHT"
      :style="{ '--list-row-padding-x': ROW_PADDING_X, paddingInline }"
      class="flex w-max min-w-full flex-col"
    >
      <ListHeader class="group sticky top-0 z-20 bg-surface-base">
        <div
          class="flex items-center ps-[calc(0.5rem+1px)]"
          role="columnheader"
        >
          <Checkbox
            :modelValue="selectAllState === 'all'"
            :indeterminate="selectAllState === 'some'"
            :aria-label="__('Select all')"
            @update:modelValue="toggleSelectAll"
          />
        </div>
        <!-- sort and drag-resize as @framework/ui's List has them -->
        <div
          v-for="column in columns"
          :key="column.fieldname"
          class="relative flex min-w-0"
          :class="alignClass(column)"
        >
          <ListHeaderCellSort
            v-if="column.sortable !== false"
            class="min-w-0"
            :direction="directionFor(sort, column.fieldname)"
            :align="column.align === 'right' ? 'end' : 'start'"
            @click="sort = nextSort(sort, column.fieldname)"
          >
            {{ column.label }}
          </ListHeaderCellSort>
          <ListHeaderCell v-else class="min-w-0">{{
            column.label
          }}</ListHeaderCell>
          <span
            v-if="column.resizable !== false"
            class="absolute inset-y-0 -right-2 flex w-2 cursor-col-resize items-center justify-center"
            @pointerdown.stop.prevent="startResize(column, $event)"
            @dblclick.stop.prevent="resetColumn(column)"
          >
            <span
              class="h-4 border-l border-outline-gray-2 opacity-0 transition-opacity group-hover:opacity-100"
              :class="{ 'opacity-100': resizingFieldname === column.fieldname }"
            />
          </span>
        </div>
      </ListHeader>
      <ListGroup
        v-for="(group, index) in groups"
        :key="group.group"
        sticky
        class="[&>[data-slot=list-group-header]]:top-8 [&>[data-slot=list-group-header]]:h-10"
        :class="index > 0 && 'pt-4'"
      >
        <template #label>
          <!-- the row's own geometry: its hover surface, the chevron in the
               checkbox lane and the value in the first column's lane -->
          <div
            class="group/title -mx-2 flex h-full w-[calc(100%+1rem)] items-center gap-2 rounded-[10px] pe-2 hover:bg-surface-gray-1"
            @click.self="toggleGroup(group)"
            @contextmenu="openMenu($event, group)"
          >
            <button
              type="button"
              class="flex h-full min-w-0 items-center gap-2"
              :aria-expanded="!isCollapsed(group)"
              @click="toggleGroup(group)"
            >
              <span class="flex w-8 shrink-0 ps-2" aria-hidden="true">
                <span
                  class="lucide-chevron-right size-4 text-ink-gray-5 transition-transform"
                  :class="!isCollapsed(group) && 'rotate-90'"
                />
              </span>
              <span
                class="truncate text-base-medium"
                :class="group.value ? 'text-ink-gray-9' : 'text-ink-gray-5'"
              >
                {{ group.value ? group.group : __('Empty') }}
              </span>
              <span class="text-base text-ink-gray-5">
                {{ group.rows.length }}
              </span>
            </button>
            <!-- shown on hover, and kept while its menu is open -->
            <div
              class="flex items-center opacity-0 focus-within:opacity-100 group-hover/title:opacity-100 has-[[aria-expanded=true]]:opacity-100"
            >
              <Button
                v-if="canCreate"
                variant="ghost"
                icon="lucide-plus"
                :aria-label="__('New {0}', [__(doctype)])"
                @click="create(group)"
              />
              <Dropdown :options="menuFor(group)">
                <Button
                  variant="ghost"
                  icon="lucide-ellipsis"
                  :aria-label="__('Group actions')"
                />
              </Dropdown>
            </div>
          </div>
        </template>
        <ListRow
          v-for="row in isCollapsed(group) ? [] : group.rows"
          :key="row.name"
          :value="row.name"
          :route="rowLink(row)"
        >
          <ListCell class="ps-[calc(0.5rem+1px)]">
            <div
              role="checkbox"
              :aria-checked="isSelected(row.name)"
              :aria-label="__('Select {0}', [row.name])"
              tabindex="0"
              @click.stop.prevent="toggle(row.name)"
              @keydown.enter.stop.prevent="toggle(row.name)"
              @keydown.space.stop.prevent="toggle(row.name)"
            >
              <Checkbox
                :modelValue="isSelected(row.name)"
                class="pointer-events-none"
                tabindex="-1"
                aria-hidden="true"
              />
            </div>
          </ListCell>
          <ListCell
            v-for="column in columns"
            :key="column.fieldname"
            :class="alignClass(column)"
          >
            <slot name="cell" :row="row" :column="column" />
          </ListCell>
        </ListRow>
      </ListGroup>
    </FrappeList>
    <GenericRowContextMenu
      v-if="contextMenu"
      :key="contextMenu.key"
      :at="contextMenu.at"
      :options="contextMenu.options"
      @close="contextMenu = null"
    />
  </ScrollArea>
</template>

<script setup>
import {
  columnTracks,
  directionFor,
  nextSort,
} from '@framework/ui/experimental/List'
import { useColumnResize } from '@framework/ui/experimental/List/useColumnResize'
import { useRowSelection } from '@framework/ui/experimental/List/useRowSelection'
import GenericRowContextMenu from '@/components/ListViews/GenericRowContextMenu.vue'
import { getGroupFilter, getGroupMenu } from '@/utils/groupMenu'
import { Button, Checkbox, Dropdown, ScrollArea } from 'frappe-ui'
import {
  List as FrappeList,
  ListCell,
  ListGroup,
  ListHeader,
  ListHeaderCell,
  ListHeaderCellSort,
  ListRow,
} from 'frappe-ui/list'
import { computed, ref } from 'vue'

// The Group by view: @framework/ui's List draws flat rows only, so this lays
// out the same frappe-ui list molecule with a ListGroup per group value.
const props = defineProps({
  groups: { type: Array, required: true },
  columns: { type: Array, required: true },
  rowLink: { type: Function, required: true },
  gutter: { type: String, default: '' },
  doctype: { type: String, required: true },
  canCreate: { type: Boolean, default: false },
})

// `filter` narrows the list by a group's value; `create` opens a new record in a group
const emit = defineEmits(['filter', 'create', 'column-resize', 'column-reset'])

const selection = defineModel('selection', { type: Array, default: () => [] })
// the server sorts the records, so a sort orders the rows inside each group
const sort = defineModel('sort', { type: Array, default: () => [] })

const { drafts, resizingFieldname, startResize, resetColumn } = useColumnResize(
  {
    onResize: (fieldname, width) => emit('column-resize', { fieldname, width }),
    onReset: (fieldname) => emit('column-reset', { fieldname }),
  },
)

const scroller = ref(null)

const rows = computed(() => props.groups.flatMap((group) => group.rows))
const { selectAllState, isSelected, toggle, toggleSelectAll } = useRowSelection(
  selection,
  rows,
  ref('name'),
)

defineExpose({
  get viewportElement() {
    return scroller.value?.viewportElement ?? null
  },
})

// the row's inset and height, as @framework/ui's List sets them: the inset goes
// on the List so the header, group labels and link rows share it
const ROW_PADDING_X = '0.5rem'
const ROW_HEIGHT = 40
const paddingInline = computed(() =>
  props.gutter ? `calc(${props.gutter} - ${ROW_PADDING_X})` : undefined,
)

const collapsedGroups = ref(new Set())

function isCollapsed(group) {
  return collapsedGroups.value.has(group.group)
}

function toggleGroup(group) {
  const collapsed = new Set(collapsedGroups.value)
  if (!collapsed.delete(group.group)) collapsed.add(group.group)
  collapsedGroups.value = collapsed
}

function collapseOthers(group) {
  collapsedGroups.value = new Set(
    props.groups.map((g) => g.group).filter((key) => key !== group.group),
  )
}

function create(group) {
  emit('create', { [group.fieldname]: group.value })
}

function toggleGroupSelection(group) {
  const names = new Set(group.rows.map((row) => row.name))
  const allSelected = group.rows.every((row) => isSelected(row.name))
  selection.value = allSelected
    ? selection.value.filter((name) => !names.has(name))
    : [...new Set([...selection.value, ...names])]
}

function menuFor(group) {
  return getGroupMenu({
    group,
    selected: group.rows.filter((row) => isSelected(row.name)).length,
    collapsed: isCollapsed(group),
    doctype: props.doctype,
    canCreate: props.canCreate,
    actions: {
      toggleSelection: () => toggleGroupSelection(group),
      create: () => create(group),
      filter: (keep) =>
        emit('filter', {
          fieldname: group.fieldname,
          value: getGroupFilter(group.value, keep),
        }),
      toggleCollapse: () => toggleGroup(group),
      collapseOthers: () => collapseOthers(group),
      expandAll: () => (collapsedGroups.value = new Set()),
    },
  })
}

const contextMenu = ref(null)

function openMenu(event, group) {
  if (event.shiftKey) return
  event.preventDefault()
  event.stopPropagation()
  contextMenu.value = {
    key: Date.now(),
    at: { x: event.clientX, y: event.clientY },
    options: menuFor(group),
  }
}

function alignClass(column) {
  return column.align === 'right' ? 'justify-end' : ''
}
</script>

<style scoped>
/* the same geometry as @framework/ui's List, so a Group by view lines up with the list view */
:deep([data-slot='list-header-border']) {
  grid-column: 2 / -1;
}

:deep([data-slot='list-row']),
:deep([data-slot='list-header']) {
  padding-inline-start: 0;
}

:deep([data-slot='list-cell']) {
  contain: inline-size;
}
</style>
